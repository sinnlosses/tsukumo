// Agent SDK による本物のセッションドライバ。
// Claude Code を子プロセスとして起こし、届いたメッセージを内部イベントに変えて流す。
// ここは `query()` を回す本体で、外に出す型は core 側か shared から取る（SDK の語彙を外へ漏らさない）。
//
// セッションは1プロセスに1つ。起こし直したときは新規から始める。画面で選ばれたときだけ前の続きから始める（`resume`）。
//
// 会話の内容（本文・ツールの入出力・セリフ）がここを通るが、ログにもファイルにも書かない。
// stderr に出すのは SDK 自身のエラー文と、Claude Code の催促が届いたという事実の1行（`isVisibleOutputNudge`。中身は写さない）だけ。

import { randomUUID, type UUID } from "node:crypto"

import { type PermissionResult, query } from "@anthropic-ai/claude-agent-sdk"

import { expressionNames as toExpressionNames } from "../../../../shared/character-pack/expression-choice.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionId } from "../../../../shared/session/session-id.ts"
import { TSUKUMO_MCP_SERVER_NAME } from "../../../core/tsukumo-tool-name.ts"
import {
  createReportDraftIntake,
  type ReportDraftIntake,
} from "../../../report/core/body/draft-component-intake.ts"
import { createReportGate, type ReportGate } from "../../../report/core/prompt/report-tool.ts"
import { bandPositionText } from "../../../work-plan/core/band-position.ts"
import { asidePromptText } from "../../core/aside-prompt.ts"
import { type CallReview, createCallReview, passRelayedEvents } from "../../core/call-review.ts"
import { createDenialGrants, type DenialGrants } from "../../core/denial-grant.ts"
import { createExternalToolMark } from "../../core/external-tool-mark.ts"
import { createInterruptMark, type InterruptMark } from "../../core/interrupt-mark.ts"
import { isSubagentMessage, toSessionEvents } from "../../core/message/sdk-message.ts"
import { createPendingAnswerQueue, type PendingAnswerQueue } from "../../core/pending-answer.ts"
import { progressNudgeSendText, stepLimitPromptText } from "../../core/progress-nudge.ts"
import { createPromptDelayWatch, type PromptDelayWatch } from "../../core/prompt-delay.ts"
import { handOffPrompt } from "../../core/prompt-handoff.ts"
import { promptOpeningEvent } from "../../core/prompt-opening-event.ts"
import { withSelfStartedTurns } from "../../core/self-started-turn.ts"
import type {
  AwakeDriver,
  SessionDriverOptions,
  SessionFailurePlace,
} from "../../core/session-driver.ts"
import { effectsOfEvent } from "../../core/session/event-effect.ts"
import {
  consumedInputUuids,
  createInputLedgerIntake,
  type InputLedgerIntake,
} from "../../core/session/input-ledger.ts"
import { createSessionEnding } from "../../core/session/session-ending.ts"
import {
  createSessionTitleIntake,
  type SessionTitleIntake,
} from "../../core/session/session-title.ts"
import { createStepWatch } from "../../core/step-watch.ts"
import { createToolHookClock } from "../../core/tool-hook-clock.ts"
import { isVisibleOutputNudge } from "../../core/visible-output-nudge.ts"
import { runEventEffect } from "./event-effect-run.ts"
import { watchProgressNudge } from "./progress-nudge-watch.ts"
import { createRtkRewrite } from "./rtk-rewrite.ts"
import { withAskAnswer } from "./sdk-ask-answer-hook.ts"
import { askGuardHook, runAskGuard, withAskGuard } from "./sdk-ask-guard.ts"
import { readContextUsage } from "./sdk-context-usage.ts"
import { handbackNoteHooks, presentSceneKeeperOf } from "./sdk-handback-note-hook.ts"
import { implementerStopHooks } from "./sdk-implementer-stop-hook.ts"
import { runLapHook, withLapHook } from "./sdk-lap-hook.ts"
import { permissionDeniedHooks } from "./sdk-permission-denied-hook.ts"
import { readPlanUsage } from "./sdk-plan-usage.ts"
import { postToolUseHooks } from "./sdk-post-tool-use-hook.ts"
import { preToolUseHooks } from "./sdk-pre-tool-use-hook.ts"
import {
  attachmentBlocks,
  createPromptStream,
  type PromptContentBlock,
} from "./sdk-prompt-stream.ts"
import { buildQuerySeedOptions } from "./sdk-query-seed.ts"
import {
  relayCommandDescriptions,
  relayPlan,
  relaySupportedModels,
} from "./sdk-session-metadata.ts"
import {
  createSessionTitleWriter,
  createSessionDigestReader,
  type SessionTitleWriter,
} from "./sdk-session.ts"
import { stopHooks } from "./sdk-stop-hook.ts"
import { tsukumoServer } from "./sdk-tool.ts"

/**
 * Claude Code の催促が届いたときに stderr へ出す1行。固定の文面だけ（届いたメッセージの中身は写さない）。
 * 出たら `CLAUDE_CODE_TERMINAL_MCP_TOOLS` が Claude Code の更新で効かなくなっている（`isVisibleOutputNudge`）。
 */
const VISIBLE_OUTPUT_NUDGE_NOTICE =
  "tsukumo: Claude Code が「本文の無い応答」の催促を差し込んだ（CLAUDE_CODE_TERMINAL_MCP_TOOLS が効いていない）\n"

/**
 * Agent SDK の駆動を1つ起こす。
 * この関数は待たない（`query()` の反復はバックグラウンドで回り続け、結果は `onEvent` に流れる）。
 * 覚えた既定を読む・見張りを起こす・履歴を復元するといった一続きの段取りは持たない（`createSessionLaunch` が持つ）。
 * 反復が例外で終わったら `session-ended` を流すだけで、プロセスは落とさない。
 */
export function startSdkDriver(given: SessionDriverOptions): AwakeDriver {
  // 駆動が送り出すイベントは全部ここを通す（依頼も SDK 由来も）。
  // claude が依頼なしで始めた続きのターンに `turn-started` を補うのに、依頼で開いたターンも見ている必要がある（`withSelfStartedTurns`）。
  const { diagnose } = given
  const failedWithError = (place: SessionFailurePlace, error: unknown): void => {
    diagnose({ flow: "swallowed-failure", place, error })
  }
  const failedWithoutError = (place: SessionFailurePlace): void => {
    failedWithError(place, undefined)
  }
  const ending = createSessionEnding(given.onEvent, (error) => {
    failedWithError("event-handler", error)
  })
  const progressNudge = watchProgressNudge(given.now, given.progressNudgeSilence, (taken) => {
    sendProgressNudge(progressNudgeSendText(taken, bandPositionText(callReview.latestPlan())))
  })
  const stepWatch = createStepWatch(given.turnStepLimit)
  const presentScene = presentSceneKeeperOf(given.mode, given.now, (kinds) => {
    diagnose({ flow: "present-scene", kinds })
  })
  const deliver = (event: SessionEvent): void => {
    presentScene.observe(event)
    progressNudge.observe(event)
    if (given.mode.kind === "work" && stepWatch.observe(event) === "exceeded") {
      sendProgressNudge(stepLimitPromptText(given.turnStepLimit))
    }
    if (event.kind === "delegate-progress" || event.kind === "progress-nudged") {
      return
    }
    if (event.kind === "turn-finished") {
      queue.dropBrief()
    }
    ending.deliver(event)
  }
  const options: SessionDriverOptions = { ...given, onEvent: withSelfStartedTurns(deliver) }
  const delayWatch = createPromptDelayWatch(diagnose)
  const input = createPromptStream(delayWatch, given.now)
  // 拒否への答えの知らせは依頼を流さない（利用者の発言ではない）。ターンが止まっていれば、続く `init` から `turn-resumed` が補われる。
  const denials = createDenialGrants({
    onEvent: options.onEvent,
    sendNotice: (text) => {
      delayWatch.pushed(options.now(), undefined)
      const uuid = push(text, [])
      ledgerIntake.noteSent(uuid, "denial-notice")
      return uuid
    },
    unrequestedAtTurnEnd: given.mode.kind === "work" ? "drop" : "show",
  })
  const queue = createPendingAnswerQueue({
    granted: denials.takeArmed,
    onChange: (pending) => {
      options.onEvent({ kind: "pending-changed", pending })
    },
    onRefused: (reason) => {
      options.onEvent({
        kind: "gate-refused",
        source: "question-brief",
        reason,
        role: "main",
        mode: "reject",
      })
    },
    onAnswered: (toolUseId, questions, answers, briefs) => {
      options.onEvent({
        kind: "question-answered",
        toolUseId,
        questions,
        answers,
        briefs,
        imageSizes: [],
        unshelvedImages: [],
      })
    },
  })

  const callReview = createCallReview(options.userPlainWords)
  const externalToolMark = createExternalToolMark()
  const toolHookClock = createToolHookClock(options.now)
  const reportGate = createReportGate(callReview.nothingNewRejected, callReview.backgroundRunning)
  const readSessionDigest = createSessionDigestReader(options.expressions)
  const titleIntake = createSessionTitleIntake()
  const titleWriter = createSessionTitleWriter()

  const session = query({
    prompt: input.stream(),
    options: {
      ...buildQuerySeedOptions(options),
      hooks: withLapHook(
        withAskAnswer(
          withAskGuard(
            {
              ...stopHooks({
                mode: options.mode,
                gate: reportGate,
                onEvent: options.onEvent,
                onGateBlock: () => {
                  diagnose({ flow: "report-gate-block" })
                },
              }),
              ...preToolUseHooks({
                gateRaised: callReview.gateRaised,
                bandPosition: callReview.bandPosition,
                gateLaneTaskIds: callReview.gateLaneTaskIds,
                externalToolMark,
                rewriteBash: createRtkRewrite(),
                ...(options.mode.kind === "work" ? { planMissing: callReview.planMissing } : {}),
                hookClock: toolHookClock,
                onEvent: options.onEvent,
                latestPlan: callReview.latestPlan,
                workflowAgentPhase: callReview.workflowAgentPhase,
                routePhaseResult: callReview.routePhaseResult,
                holdLaunch: callReview.holdLaunch,
                runningLaneTaskIds: callReview.runningLaneTaskIds,
                reviewByGrant: denials.review,
              }),
              ...postToolUseHooks({
                onEvent: options.onEvent,
                externalToolMark,
                hookClock: toolHookClock,
                diagnose,
              }),
              ...permissionDeniedHooks(denials.deny),
              ...implementerStopHooks(
                callReview,
                () => {
                  failedWithoutError("implementer-stop-unreported")
                },
                options.onEvent,
              ),
              ...handbackNoteHooks(
                callReview,
                () => {
                  failedWithoutError("handback-head-mismatch")
                },
                presentScene.take,
              ),
            },
            options.mountWorkflowPlugin,
            (stdin) => runAskGuard(options.workflowTw, stdin),
            failedWithoutError,
          ),
          options.mountWorkflowPlugin
            ? [askGuardHook((stdin) => runAskGuard(options.workflowTw, stdin), failedWithoutError)]
            : [],
          queue.ask,
        ),
        options.mountWorkflowPlugin,
        (stdin) => runLapHook(options.workflowTw, stdin),
        failedWithoutError,
      ),
      mcpServers: {
        [TSUKUMO_MCP_SERVER_NAME]: tsukumoServer({
          expressions: options.expressions,
          mode: options.mode,
          callReview,
          onReportTitle: titleIntake.note,
          cwd: options.cwd,
          onEvent: options.onEvent,
          holdBrief: queue.holdBrief,
          allowsRemember: externalToolMark.allowsRemember,
          requestPermission: denials.request,
        }),
      },
      canUseTool: (toolName, toolInput, { signal, toolUseID }) =>
        askForAnswer(queue, toolUseID, toolName, toolInput, signal),
    },
  })

  const interruptMark = createInterruptMark()

  // 依頼も差し戻しに見せる（新しい事実の届いた印。`CallReview`）。
  const emitTurnOpening = (event: SessionEvent): void => {
    interruptMark.observe(event)
    externalToolMark.observe(event)
    // 関所には、補足メッセージ・依頼の始まりも見せる（メインのメッセージからは届かない）。
    reportGate.observe(event)
    for (const passed of callReview.pass(event)) {
      options.onEvent(passed)
    }
  }

  const ledgerIntake = createInputLedgerIntake()
  const draftIntake = createReportDraftIntake()
  const push = (text: string, attachments: readonly PromptContentBlock[]): UUID => {
    const uuid = randomUUID()
    input.push({ text, attachments, uuid })
    return uuid
  }

  // 依頼を流さない（差し込みは利用者の発言ではない）。ターンの始まりは続く `init` から `turn-resumed` が補う。
  const sendProgressNudge = (prompt: string): void => {
    if (ending.ended()) {
      return
    }
    emitTurnOpening({ kind: "progress-nudged" })
    delayWatch.pushed(options.now(), undefined)
    ledgerIntake.noteSent(push(prompt, []), "progress-nudge")
  }

  void applyNeutralOutputStyle(session)
  void relayMessages({
    session,
    options,
    reportGate,
    callReview,
    titleIntake,
    titleWriter,
    delayWatch,
    interruptMark,
    ledgerIntake,
    draftIntake,
    denials,
  })
  void relayCommandDescriptions(session, options)
  void relayPlan(session, options)
  void relaySupportedModels(session, options)
  // 起こした effort は `query()` に渡した値なので、最初のターンが終わるのを待たずに出す。
  options.onEvent({ kind: "effort-changed", effort: options.effort })
  // 起こし直すと状態は初期値へ戻るので、プロジェクトの設定を読まなかったことは代ごとに流し直す。
  if (!options.folderTrusted) {
    options.onEvent({ kind: "project-settings-skipped" })
  }

  return {
    prompt: (prompt, opening, target) => {
      // 記録（`request` / `aside`）へ行くのは画像のコピーと id・文書の名前と大きさだけで、原寸と文書の中身は入力のストリームへ流れる（棚の分は棚の寿命で捨てる）。
      const uuid = handOffPrompt({
        now: options.now,
        watch: delayWatch,
        push: () =>
          push(
            opening === "aside" ? asidePromptText(prompt.text, target?.label) : prompt.text,
            attachmentBlocks(prompt),
          ),
        record: () => emitTurnOpening(promptOpeningEvent(opening, prompt, target)),
      })
      ledgerIntake.noteSent(uuid, opening, target?.key)
    },
    promptWithoutRecord: (text) => {
      // `request` を流さない（送った文面をログにも記録にも残さない）。
      // 代わりにターンの始まりだけを流し、吹き出しと進行中の印は依頼と同じに動かす。
      emitTurnOpening({ kind: "turn-started" })
      delayWatch.pushed(options.now(), undefined)
      push(text, [])
    },
    interrupt: async () => {
      delayWatch.discard()
      interruptMark.send()
      await session.interrupt()
    },
    // 答え待ちの列に無い id は、自動判定の拒否への答え。
    answer: (id, answer) => queue.answer(id, answer) || denials.answer(id, answer),
    pending: () => queue.list(),
    readContextUsage: () => readContextUsage(session, failedWithError),
    readPlanUsage: async () => {
      const report = await readPlanUsage(session, failedWithError)
      presentScene.notePlanUsage(report)
      return report
    },
    readSessionDigest,
    setModel: async (model) => {
      await session.setModel(model)
      // サイドバーの `<select>` は `state.model` をそのまま出すので、ここで確認の合図を出さないと次のターンの `init` まで古い値に居座る。
      options.onEvent({ kind: "model-changed", model })
    },
    // SDK が受け付けたら、その値を確認の合図として流す（`setModel` と同じ）。
    setEffort: async (effort) => {
      await session.applyFlagSettings({ effortLevel: effort })
      options.onEvent({ kind: "effort-changed", effort })
    },
    setPermissionMode: async (mode) => {
      await session.setPermissionMode(mode)
      options.onEvent({ kind: "permission-mode-changed", mode })
    },
    noteUserTitle: titleWriter.noteUserTitle,
    ended: ending.ended,
    close: () => {
      progressNudge.close()
      delayWatch.discard()
      queue.settleAll()
      denials.clear()
      input.end()
      session.close()
    },
  }
}

type MessageRelayPorts = {
  readonly session: AsyncIterable<unknown>
  readonly options: SessionDriverOptions
  readonly reportGate: ReportGate
  readonly callReview: CallReview
  readonly titleIntake: SessionTitleIntake
  readonly titleWriter: SessionTitleWriter
  readonly delayWatch: PromptDelayWatch
  readonly interruptMark: InterruptMark
  readonly ledgerIntake: InputLedgerIntake
  readonly draftIntake: ReportDraftIntake
  readonly denials: Pick<DenialGrants, "finishTurn">
}

/**
 * 届いたメッセージを内部イベントに変えて流し続ける。
 * 反復を包む `try`/`catch` はここだけで、反復が終わる・落ちるのどちらもセッションの終わりとして扱う。
 *
 * `report` の関所（`reportGate`）にはメインのメッセージから出たイベントだけを見せる。
 * サブエージェントの本文を数えない。関所を登録していないときも見せるが、判定されないだけ。
 *
 * メインのイベントと、委譲先のメッセージから出た返却は `CallReview` を通す（`passRelayedEvents`）。
 * 呼び出しは同じ呼び出しの結果まで預かり、差し戻した呼び出しを描かない。
 *
 * `titleIntake` が覚えている題（`report` の `title` 引数）もターンの終わりに取り出し、`titleWriter` で書く。
 * 入力の記録（`ledgerIntake`）もメインのメッセージを見て、ターンの終わりに書く。
 * 最後の補足メッセージを受け取ったターンの `turn-finished` には、差し戻しと関所へ渡す前に `asideConsumed` を立てる。
 * 書いている途中の `report` の部品（`draftIntake`）もメインの断片から切り出し、変換したイベントの後ろに並べる。
 * メインのターンが終わったら、そのターンが受け取った入力を `denials` に見せ、使われなかった一度だけの許可を捨てさせる。
 */
async function relayMessages({
  session,
  options,
  reportGate,
  callReview,
  titleIntake,
  titleWriter,
  delayWatch,
  interruptMark,
  ledgerIntake,
  draftIntake,
  denials,
}: MessageRelayPorts): Promise<void> {
  // セッションIDは `session-info`（ターンのたびに届く）から取り、ターンが終わるたびに印を付け直す（`markSession`）。
  let sessionId: SessionId | undefined = undefined
  try {
    for await (const message of session) {
      const fromMain = !isSubagentMessage(message)
      if (fromMain) {
        delayWatch.received(options.now())
        ledgerIntake.observe(message)
      }
      // 環境変数が効かなくなったことに気づくための1行。届いた事実だけで、中身は写さない。
      if (fromMain && isVisibleOutputNudge(message)) {
        process.stderr.write(VISIBLE_OUTPUT_NUDGE_NOTICE)
      }
      const converted = withAsideConsumed(
        toSessionEvents(message, toExpressionNames(options.expressions), interruptMark.sent()),
        fromMain && ledgerIntake.lastAsideConsumed(message),
      )
      const drafted = fromMain ? draftIntake.observe(message) : []
      const events = passRelayedEvents(callReview, [...converted, ...drafted], fromMain)
      for (const event of events) {
        if (fromMain) {
          reportGate.observe(event)
        }
        if (event.kind === "session-info") {
          sessionId = event.sessionId
        }
        if (fromMain && event.kind === "turn-finished") {
          denials.finishTurn(consumedInputUuids(message))
        }
        interruptMark.observe(event)
        for (const effect of effectsOfEvent(event, fromMain, options.mode, sessionId)) {
          runEventEffect(effect, message, { options, ledgerIntake, titleIntake, titleWriter })
        }
        options.onEvent(event)
      }
    }
    options.onEvent({ kind: "session-ended", reason: "セッションが終了した" })
  } catch (error) {
    options.onEvent({ kind: "session-ended", reason: describeError(error) })
  }
}

/** ターンが最後の補足メッセージを受け取っていたなら、そのメッセージから出た `turn-finished` に印を立てる。 */
function withAsideConsumed(
  events: readonly SessionEvent[],
  consumed: boolean,
): readonly SessionEvent[] {
  return consumed
    ? events.map((event) =>
        event.kind === "turn-finished" ? { ...event, asideConsumed: true } : event,
      )
    : events
}

/**
 * グローバルの出力スタイル（`~/.claude/settings.json` の `outputStyle`）をこのセッションの中だけ中立に戻す。
 * そうしないと人格が二重に効く（パックの `persona.md` と、全プロジェクトに効く出力スタイルが重なる。実測: 応答が両方の人格を名乗った）。
 *
 * 触るのはセッション限りのフラグ層だけで、設定ファイルは書き換えない（`updateSettings` のほうはファイルを書くので使わない）。
 * 失敗しても続行する。人格が二重になるだけで、セッション自体は動く。
 */
async function applyNeutralOutputStyle(session: {
  readonly applyFlagSettings: (settings: { readonly outputStyle: string }) => Promise<void>
}): Promise<void> {
  try {
    await session.applyFlagSettings({ outputStyle: "default" })
  } catch {
    // 中立に戻せなかっただけなので、何も流さずに諦める。
  }
}

/**
 * 許可要求と質問を答え待ちの列へ回す。
 * `canUseTool` の戻り値の型（`PermissionResult`）に合わせるのはここだけで、列の側は SDK を知らない（構造は一致している）。
 */
function askForAnswer(
  queue: PendingAnswerQueue,
  id: string,
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
): Promise<PermissionResult> {
  return queue.ask({ id, toolName, input, signal })
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "原因不明"
}
