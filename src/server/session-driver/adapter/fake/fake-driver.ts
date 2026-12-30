// fake driver。claude を起こさずに、疑似セッションどおりのイベントを時間の順に流す。
// `TSUKUMO_DRIVER=fake` で選ぶ。
//
// 用途は目視確認と Playwright。
// 疑似セッションは手で書いた架空の会話だけで、実物の transcript は使わない。

import type { Expression } from "../../../../shared/character-pack/expression.ts"
import type { Answer, PendingAsk } from "../../../../shared/session-driver/pending-ask.ts"
import type { EffortLevel, PermissionMode } from "../../../../shared/session/run-setting-value.ts"
import { UNAVAILABLE_SESSION_DIGEST } from "../../../../shared/session/session-digest.ts"
import type { SessionEvent, SessionInfoEvent } from "../../../../shared/session/session-event.ts"
import { sessionIdSchema } from "../../../../shared/session/session-id.ts"
import { UNAVAILABLE_SESSION_TURN_LIST } from "../../../../shared/session/session-turn-list.ts"
import { createCallReview } from "../../core/call-review.ts"
import type { LaunchSettings } from "../../core/hibernation.ts"
import { reportEvents } from "../../core/message/sdk-report-message.ts"
import { promptOpeningEvent } from "../../core/prompt-opening-event.ts"
import type { AwakeDriver, SessionStart } from "../../core/session-driver.ts"
import {
  FAKE_MODEL_EFFORT_SUPPORT,
  FAKE_PLAN,
  FAKE_PLAN_USAGE,
  fakeContextUsage,
} from "./fake-fixed-reply.ts"
import { type FakeSession, type FakeSessionStep, startupSteps } from "./fake-session.ts"

const FAKE_SESSION_ID = sessionIdSchema.parse("fake-session")

export type FakeDriverOptions = {
  readonly session: FakeSession
  /**
   * 起こした直後に `opening` へ続けて流す場面の名前（`TSUKUMO_FAKE_SCENE`）。依頼を送らずに特定の状態を出すための口。
   * 名前が疑似セッションに無ければ `opening` だけを流す。
   */
  readonly scene?: string
  /**
   * `scene` の手を先頭から何個まで流すか（`TSUKUMO_FAKE_SCENE_UNTIL`）。場面の途中の画を撮るための口。
   * `undefined` なら全部流す。`opening` と、依頼で流れる次の場面には効かない。
   */
  readonly sceneUntil?: number
  /**
   * 起こすときのモデル・effort・許可モード。
   * 疑似セッションが流す `session-info` にもこの値を載せる。
   * 固定値のままだと、歯車で既定を変えて起こし直しても帯が疑似セッションに書いた値を出してしまう（本物は SDK の `init` が実際に起こした値を返す）。
   */
  readonly settings: LaunchSettings
  /** 休止で閉じた駆動が残した続きの位置。本物の transcript の代わり。 */
  readonly resumeFrom: FakeResumePoint
  /**
   * 最初のビュー（ブラウザのタブ）が繋がったら解ける約束。`opening` と名指しの場面はこれが解けてから流し始める。
   * 起こした直後から流すと、ページが繋がる前に届いたぶんは `hello` の状態に畳まれ、どこからが `events` として届くかが開くまでの時間で変わる（E2E のメッセージの列が走らせるたびに揃わない）。
   * 起こし直した代はもう繋がっているので、解けた約束を渡す。
   */
  readonly firstViewer: Promise<void>
  /** キャラクターパックにある表情名。`report` の `closing` の表情を本物と同じに畳む。 */
  readonly expressions: readonly Expression[]
  /** 内部イベントを受け取る関数（本物の駆動と同じ契約）。 */
  readonly onEvent: (event: SessionEvent) => void
}

/**
 * 休止で閉じた fake driver が残す続きの位置。
 * 疑似セッションの場面の欄 `resume`（続きのセッションとして過去の transcript を指す）とは別のもの。
 */
export type FakeResumePoint =
  | { readonly kind: "unopened" }
  | {
      readonly kind: "opened"
      /** 次の依頼で流す場面の番号。 */
      readonly playedTurns: number
      /** 最後の `session-info` のスキルとエージェントの名前と作業ディレクトリ。 */
      readonly carried: CarriedSessionInfo
    }

export type FakeDriver = AwakeDriver & { readonly resumePoint: () => FakeResumePoint }

/**
 * 休止のラッパー（`createHibernatingDriver`）へ渡す起こし方。
 * 起こすたびに、直前に起こした fake driver が残した続きの位置から起こす。
 */
export function fakeLauncher(
  options: Omit<FakeDriverOptions, "settings" | "resumeFrom" | "onEvent">,
): (
  start: SessionStart,
  settings: LaunchSettings,
  onEvent: (event: SessionEvent) => void,
) => AwakeDriver {
  let previous: FakeDriver | undefined
  return (_start, settings, onEvent) => {
    const driver = startFakeSession({
      ...options,
      settings,
      resumeFrom: previous?.resumePoint() ?? { kind: "unopened" },
      onEvent,
    })
    previous = driver
    return driver
  }
}

/**
 * fake driver を起こす。最初のビューが繋がったら `opening` の場面を流し始め、`prompt()` のたびに次の場面を流す。
 * 答え待ち（`pending-changed`）も疑似セッションから登録され、`answer()` で解けて次の `pending-changed` が流れる（本物の `canUseTool` と同じ見え方になる）。
 *
 * `options.scene` に名前があれば、その場面を `opening` の続きとして流し、次の `prompt()` はその次の場面から続く。
 */
function startFakeSession(options: FakeDriverOptions): FakeDriver {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  // 最初のビューを待つあいだに閉じられたら、あとから流し始めない。
  let closed = false
  let ended = false
  let pending: readonly PendingAsk[] = []
  // 疑似セッションが登録した自動判定の拒否の id。答えると下げるだけで、モデルへの知らせも一度だけの許可の印も無い。
  let denials: readonly string[] = []
  // いま動いているモデルと許可モード。起こした既定から始まり、`setModel` / `setPermissionMode` で変わる（本物は SDK が持つ値で、ここはその代わり）。
  let model: string = options.settings.model
  let permissionMode: PermissionMode = options.settings.permissionMode
  // いま効いている effort。起こした直後・`setEffort` のたび・ターンが終わるたびに画面へ流す。
  let effort: EffortLevel = options.settings.effort
  // 差し戻しの預かり（本物の駆動と同じ `CallReview`）。
  // handler が無いので判定はしない。疑似セッションが書いた `tool-finished` の `isError` に従って、描くか捨てるかだけが決まる。
  const callReview = createCallReview()
  // 最後に流した `session-info` のスキルとエージェントの名前と作業ディレクトリ。
  // `setModel` が流す `session-info` にも載せる（本物の `init` は毎回全部を送るので、空で上書きすると疑似だけ候補と基準が消える）。
  let carried: CarriedSessionInfo =
    options.resumeFrom.kind === "opened"
      ? options.resumeFrom.carried
      : { skillNames: [], agentNames: [] }
  // opening を流し始めたか。休止から起こした代は流さない。
  let opened = options.resumeFrom.kind === "opened"

  const emit = (event: SessionEvent): void => {
    if (event.kind === "pending-changed") {
      pending = event.pending
    }
    if (event.kind === "permission-denied") {
      denials = [...denials, event.denial.toolUseId]
    }
    if (event.kind === "permission-denial-settled") {
      denials = denials.filter((id) => id !== event.toolUseId)
    }
    if (event.kind === "session-info") {
      carried = {
        skillNames: event.skillNames,
        agentNames: event.agentNames,
        ...(event.cwd === undefined ? {} : { cwd: event.cwd }),
      }
    }
    if (event.kind === "session-ended") {
      ended = true
    }
    const events =
      event.kind === "report" ? reportEvents(event.toolUseId, event, options.expressions) : [event]
    const passedEvents = events.flatMap((normalized) => callReview.pass(normalized))
    for (const passed of passedEvents) {
      // 疑似セッションが書いた `session-info` のモデル・許可モードはいまの値で置き換える（疑似セッションの持ち物ではなく、起こし方で決まる値なので）。
      options.onEvent(
        passed.kind === "session-info" ? { ...passed, model, permissionMode } : passed,
      )
    }
    // ターンが終わるたびに、そのとき効いている effort を見届けたことにする（本物の `Stop` フック入力を疑似する）。
    // `callReview.pass` は通さない（差し戻しとは無関係）。
    if (event.kind === "turn-finished") {
      options.onEvent({ kind: "setting-confirmed", setting: "effort", value: effort })
    }
  }

  // 次のターンの頭で、いま効いているモデル・effort・許可モードを見届けたことにする（本物の `init` とフック入力を疑似する）。
  const confirmSettings = (): void => {
    options.onEvent({ kind: "setting-confirmed", setting: "model", value: model })
    options.onEvent({ kind: "setting-confirmed", setting: "effort", value: effort })
    options.onEvent({ kind: "setting-confirmed", setting: "permissionMode", value: permissionMode })
  }

  // `waitForAnswer` の手の続きを、答え待ちが尽きるまで預かる。
  let heldUntilAnswered: readonly (() => void)[] = []

  // 次の手の setTimeout は前の手が発火してから差分の時間で登録する。
  // 絶対時刻でまとめて登録すると、CPU を奪われて止まったあとに期限切れの手がまとめて発火し、手のあいだの間隔が消える。
  // 同じ afterMs の手は setTimeout を挟まずに続けて流す（挟むと hello と最初の events の境目が揺れる）。
  const play = (steps: readonly FakeSessionStep[], startMs: number): void => {
    const playFrom = (index: number, firedAtMs: number): void => {
      const step = steps[index]
      if (step === undefined) {
        return
      }
      if (step.waitForAnswer) {
        if (pending.length === 0) {
          playStep(index, 0)
        } else {
          heldUntilAnswered = [...heldUntilAnswered, () => playStep(index, 0)]
        }
        return
      }
      playStep(index, firedAtMs)
    }
    const playStep = (index: number, firedAtMs: number): void => {
      const step = steps[index]
      if (step === undefined) {
        return
      }
      const delay = step.afterMs - firedAtMs
      if (delay <= 0) {
        emit(step.event)
        playFrom(index + 1, step.afterMs)
        return
      }
      const timer = setTimeout(() => {
        timers.delete(timer)
        emit(step.event)
        playFrom(index + 1, step.afterMs)
      }, delay)
      timers.add(timer)
    }
    playFrom(0, startMs)
  }

  const settle = (id: string, answer: Answer): boolean => {
    const ask = pending.find((candidate) => candidate.id === id)
    if (ask === undefined) {
      if (!denials.includes(id) || answer.kind === "answers") {
        return false
      }
      emit({ kind: "permission-denial-settled", toolUseId: id })
      return true
    }
    // 本物の駆動（`PendingAnswerQueue`）と同じで、質問に答えが付いたら記録を流す。
    // これが無いと、疑似セッションで目視するときだけ質問の記録が残らない。
    if (ask.kind === "question" && answer.kind === "answers") {
      emit({
        kind: "question-answered",
        toolUseId: ask.id,
        questions: ask.questions,
        answers: answer.answers,
        briefs: ask.briefs,
        imageSizes: [],
        unshelvedImages: [],
      })
    }
    emit({ kind: "pending-changed", pending: pending.filter((candidate) => candidate.id !== id) })
    if (pending.length === 0) {
      const released = heldUntilAnswered
      heldUntilAnswered = []
      for (const release of released) {
        release()
      }
    }
    return true
  }

  // 本物の駆動は `accountInfo()` を起動直後に1回だけ取りに行く（`relayPlan`）。
  // fake driver は claude を起こさないので、疑似セッションで画面を確かめられるように固定値を1回流す。
  emit({ kind: "plan", plan: FAKE_PLAN })
  // 同じく `supportedModels()` の代わり（`relaySupportedModels`）。
  emit({ kind: "model-effort-support", models: FAKE_MODEL_EFFORT_SUPPORT })
  // 本物の駆動と同じく、起こした effort を最初のターンを待たずに流す。
  options.onEvent({ kind: "effort-changed", effort })
  // 休止から起こしたときは、本物の `resume` の `init` に当たる `session-info` を流す。
  if (options.resumeFrom.kind === "opened") {
    emit({ kind: "session-info", ...sessionInfo(), ...carried })
  }

  // `firstViewer` は resolve だけで reject しない（`Promise.withResolvers` の resolve のみ呼ばれる）。
  options.firstViewer.then(
    () => {
      if (closed || opened) {
        return
      }
      opened = true
      play(startupSteps(options.session, options.scene, options.sceneUntil), 0)
    },
    () => {},
  )
  const namedIndex = options.session.turns.findIndex((scene) => scene.name === options.scene)
  let playedTurns =
    options.resumeFrom.kind === "opened" ? options.resumeFrom.playedTurns : namedIndex + 1

  /** 次の場面を流す（依頼でも、記録に残さない依頼でも同じ）。 */
  const playNextTurn = (): void => {
    const turns = options.session.turns
    const scene = turns.length === 0 ? undefined : turns[playedTurns % turns.length]
    playedTurns += 1
    confirmSettings()
    if (scene !== undefined) {
      play(scene.steps, 0)
    }
  }

  return {
    prompt: (prompt, opening, target) => {
      // 疑似セッションを流すだけの駆動でも、記録へ落とすのは本物と同じ口。
      emit(promptOpeningEvent(opening, prompt, target))
      playNextTurn()
    },
    promptWithoutRecord: () => {
      // 記録に残さない依頼。本物と同じく `request` の代わりにターンの始まりだけを流し、文面はどこにも残さない（疑似セッションは次の場面へ進む）。
      emit({ kind: "turn-started" })
      playNextTurn()
    },
    interrupt: () => {
      emit({ kind: "turn-finished", outcome: { kind: "interrupted" } })
      return Promise.resolve()
    },
    answer: (id, answer) => settle(id, answer),
    pending: () => pending,
    // 本物は SDK に問い合わせる。
    // fake driver は claude を起こさないので、いま動いているモデルだけを載せた固定の内訳を返す（画面の札を疑似セッションでも確かめられるように）。
    readContextUsage: () => Promise.resolve({ kind: "ready", usage: fakeContextUsage(model) }),
    // 本物は SDK の実験中の口に問い合わせる。fake driver は claude を起こさないので、固定のプラン使用量を返す。
    readPlanUsage: () => Promise.resolve({ kind: "ready", usage: FAKE_PLAN_USAGE }),
    // 本物は transcript を読む。fake driver は疑似セッションに書いた架空の中身を返す。
    readSessionDigest: (sessionId) =>
      Promise.resolve(options.session.sessionDigests[sessionId] ?? UNAVAILABLE_SESSION_DIGEST),
    readSessionTurns: (sessionId) =>
      Promise.resolve(options.session.sessionTurnLists[sessionId] ?? UNAVAILABLE_SESSION_TURN_LIST),
    setModel: (next) => {
      model = next
      emit({ kind: "session-info", ...sessionInfo(), ...carried })
      return Promise.resolve()
    },
    // 本物の `setEffort` と同じく、受け付けた値をすぐ流す。
    setEffort: (next) => {
      effort = next
      options.onEvent({ kind: "effort-changed", effort })
      return Promise.resolve()
    },
    // 本物と同じく受け付けの合図だけを流す（見届けは次のターンの頭の `confirmSettings` で流れる）。
    setPermissionMode: (mode) => {
      permissionMode = mode
      options.onEvent({ kind: "permission-mode-changed", mode })
      return Promise.resolve()
    },
    noteUserTitle: () => {},
    ended: () => ended,
    close: () => {
      closed = true
      heldUntilAnswered = []
      for (const timer of timers) {
        clearTimeout(timer)
      }
      timers.clear()
      return Promise.resolve()
    },
    resumePoint: () => (opened ? { kind: "opened", playedTurns, carried } : { kind: "unopened" }),
  }
}

/**
 * `session-info` の土台。fake driver なので固定値（本物は SDK の `init` から来る）。ここに会話の内容は入らない。
 *
 * 形は `SessionEvent`（`kind: "session-info"`）と同じものを使う。
 * `model` / `permissionMode` がここで `| undefined` なのは、SDK の `init` をそのまま写す境界だから（`docs/coding-standards.md`「「無いかもしれない」値」の例外1）。
 * 値そのものは `emit` が載せ替えるので、この土台が持つのは「無い」のまま。
 */
function sessionInfo(): Omit<SessionInfoEvent, "kind"> {
  return {
    sessionId: FAKE_SESSION_ID,
    model: undefined,
    permissionMode: undefined,
    slashCommands: [],
    terminalSlashCommands: [],
    skillNames: [],
    agentNames: [],
  }
}

type CarriedSessionInfo = Pick<SessionInfoEvent, "skillNames" | "agentNames" | "cwd">
