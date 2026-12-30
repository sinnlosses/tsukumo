// Agent SDK による本物のセッションドライバ。
// Claude Code を子プロセスとして起こし、届いたメッセージを内部イベントに変えて流す。
// ここは `query()` を回す本体で、外に出す型は core 側か shared から取る（SDK の語彙を外へ漏らさない）。
//
// 駆動1つが持つセッションは1つ。起こし直したときは新規から始める。画面で選ばれたときだけ前の続きから始める（`resume`）。
//
// 会話の内容（本文・ツールの入出力・セリフ）がここを通るが、ログにもファイルにも書かない。

import { randomUUID, type UUID } from "node:crypto"

import { type PermissionResult, query } from "@anthropic-ai/claude-agent-sdk"

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { TSUKUMO_MCP_SERVER_NAME } from "../../../core/tsukumo-tool-name.ts"
import { createReportDraftIntake } from "../../../report/core/body/draft-component-intake.ts"
import { createReportGate } from "../../../report/core/prompt/report-tool.ts"
import { bandPositionText } from "../../../work-plan/core/band-position.ts"
import { asidePromptText } from "../../core/aside-prompt.ts"
import { createCallReview } from "../../core/call-review.ts"
import { createDenialGrants } from "../../core/denial-grant.ts"
import { createExternalToolMark } from "../../core/external-tool-mark.ts"
import { createInterruptMark } from "../../core/interrupt-mark.ts"
import { pastedPromptText } from "../../core/pasted-content.ts"
import { createPendingAnswerQueue, type PendingAnswerQueue } from "../../core/pending-answer.ts"
import { progressNudgeSendText } from "../../core/progress-nudge.ts"
import { createPromptDelayWatch } from "../../core/prompt-delay.ts"
import { handOffPrompt } from "../../core/prompt-handoff.ts"
import { promptOpeningEvent } from "../../core/prompt-opening-event.ts"
import { withSelfStartedTurns } from "../../core/self-started-turn.ts"
import type {
  AwakeDriver,
  SessionDriverOptions,
  SessionFailurePlace,
} from "../../core/session-driver.ts"
import { createInputLedgerIntake } from "../../core/session/input-ledger.ts"
import { createSessionEnding } from "../../core/session/session-ending.ts"
import { createSessionTitleIntake } from "../../core/session/session-title.ts"
import { createStepWatch } from "../../core/step-watch.ts"
import { createToolHookClock } from "../../core/tool-hook-clock.ts"
import { watchProgressNudge } from "./progress-nudge-watch.ts"
import { readContextUsage } from "./sdk-context-usage.ts"
import { driverHooks } from "./sdk-driver-hook.ts"
import { createEventDelivery } from "./sdk-event-delivery.ts"
import { presentSceneKeeperOf } from "./sdk-handback-note-hook.ts"
import { relayMessages } from "./sdk-message-relay.ts"
import { readPlanUsage } from "./sdk-plan-usage.ts"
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
import { createSessionTitleWriter, createSessionDigestReader } from "./sdk-session.ts"
import { tsukumoServer } from "./sdk-tool.ts"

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
  const deliver = createEventDelivery({
    mode: given.mode,
    turnStepLimit: given.turnStepLimit,
    presentScene,
    progressNudge,
    stepWatch,
    // `queue` と `sendProgressNudge` は後で作るので、呼ばれた時点で引く。
    dropBrief: () => {
      queue.dropBrief()
    },
    sendNudge: (prompt) => {
      sendProgressNudge(prompt)
    },
    ending,
  })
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
  const queue = createAnswerQueue(denials.takeArmed, options.onEvent)

  const callReview = createCallReview(options.userPlainWords)
  const externalToolMark = createExternalToolMark()
  const toolHookClock = createToolHookClock(options.now)
  const reportGate = createReportGate(callReview.nothingNewRejected, callReview.backgroundRunning)
  const digestReader = createSessionDigestReader(options.expressions)
  const titleIntake = createSessionTitleIntake()
  const titleWriter = createSessionTitleWriter()

  const session = query({
    prompt: input.stream(),
    options: {
      ...buildQuerySeedOptions(options),
      hooks: driverHooks({
        options,
        reportGate,
        callReview,
        externalToolMark,
        toolHookClock,
        denials,
        ask: queue.ask,
        takePresentScene: presentScene.take,
        failedWithoutError,
      }),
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
  const relayed = relayMessages({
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
        push: () => {
          const text = pastedPromptText(prompt.text, prompt.pastes ?? [], () =>
            randomUUID().slice(0, 4),
          )
          return push(
            opening === "aside" ? asidePromptText(text, target?.label) : text,
            attachmentBlocks(prompt),
          )
        },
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
    readSessionDigest: digestReader.read,
    readSessionTurns: digestReader.turns,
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
      return relayed
    },
  }
}

/** 答え待ちの列を作る。列の変化・問いの拒み・答えは、イベントにして `onEvent` へ流す。 */
function createAnswerQueue(
  granted: Parameters<typeof createPendingAnswerQueue>[0]["granted"],
  onEvent: (event: SessionEvent) => void,
): PendingAnswerQueue {
  return createPendingAnswerQueue({
    granted,
    onChange: (pending) => {
      onEvent({ kind: "pending-changed", pending })
    },
    onRefused: (reason) => {
      onEvent({
        kind: "gate-refused",
        source: "question-brief",
        reason,
        role: "main",
        mode: "reject",
      })
    },
    onAnswered: (toolUseId, questions, answers, briefs) => {
      onEvent({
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
