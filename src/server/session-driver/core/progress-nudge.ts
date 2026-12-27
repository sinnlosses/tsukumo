// 進みの差し込み。委譲中に吹き出しが黙り続けたとき、委譲先の進みの1行（`delegate-progress`）をメインへ差し込む。
// バックグラウンドのサブエージェントがいなくてバックグラウンドの Bash だけを待っているときは、要約の代わりに待っている件数だけを差し込む。
// 黙りの間（既定5分）で差し込むかは3つの状態だけで決め、要約の文面は見ない:
// 委譲中か（バックグラウンドのサブエージェントか Bash が顔ぶれにいる）、最後に描いたセリフからの経過、
// そのあとに新しい要約が届いたか（バックグラウンドの Bash だけの待ちでは要らない）。
// これとは別に、`phase_result` が帯を動かしたとき（`delegate-returned` の `phase-done`・`phase-skipped`）は黙りを待たずに差し込む。
// 預けているあいだに何度進んでも最新の1通だけで、`stopped` は差し込まない。
// レーンの返却（`lane-returned`）は、レーンごとの最新の1通を預け、1回の差し込みにまとめる（行ごとにタスクの ID を添える）。メインの預かりも同時にあれば同じ1回に含める。
//
// 時計もタイマーも持たない。時刻は `observe` と `take` の引数で受け、待つのは呼び手が `due` の時刻まで。
// メインがターンの途中のあいだは差し込まず、ターンが終わるまで預ける。
// 預けているあいだにセリフが描かれたら、要約はそのセリフより前のものになるので捨てる。
//
// 要約は委譲先の会話から作られた字なので、ここから先は差し込む文面にだけ入れる。

import type { TaskId } from "../../../shared/session-driver/task-id.ts"
import type { DelegateReturn, PhasePosition } from "../../../shared/session/delegate-return.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import {
  progressNudgeSilenceMs,
  type ProgressNudgeSilence,
} from "../../../shared/session/speaking-pace.ts"

export type ProgressNudgeDue =
  | { readonly kind: "none" }
  | { readonly kind: "at"; readonly at: number }

/** 返却が進めたフェーズ。`phase` は返却が申告したフェーズの言い方で、番号なら `n/m`、フェーズの id ならその id。 */
type AdvancedPhase = {
  readonly phase: string
  readonly summary: string
  readonly skipped: boolean
}

export type ProgressNudgeTake =
  | { readonly kind: "none" }
  | { readonly kind: "nudge"; readonly summary: string }
  | { readonly kind: "shell-wait"; readonly count: number }
  | ({ readonly kind: "phase-advanced" } & AdvancedPhase)
  | {
      readonly kind: "lanes-advanced"
      /** レーンごとの最新の1通。メインの預かりが同時にあれば `taskId` の無い1件で含む。 */
      readonly advances: readonly (AdvancedPhase & { readonly taskId?: string })[]
    }

export type ProgressNudgeSend = Exclude<ProgressNudgeTake, { readonly kind: "none" }>

export type ProgressNudge = {
  /** 駆動が送り出すイベントを、送り出した時刻と一緒に渡す。 */
  readonly observe: (event: SessionEvent, at: number) => void
  /** いまの状態のままなら差し込む時刻。バックグラウンドの待ちが無い・バックグラウンドのサブエージェントがいるのに新しい要約が無い・ターンの途中なら `none`。バックグラウンドの Bash だけの待ちは要約が無くても差し込む。 */
  readonly due: () => ProgressNudgeDue
  /** `at` が差し込む時刻を過ぎていれば最新の要約を1通（バックグラウンドの Bash だけの待ちなら待っている件数を）取り出し、時計をそこから測り直す。 */
  readonly take: (at: number) => ProgressNudgeTake
}

type LatestSummary = { readonly kind: "none" } | { readonly kind: "fresh"; readonly text: string }

type PhaseAdvanced =
  | { readonly kind: "none" }
  | (Extract<ProgressNudgeTake, { readonly kind: "phase-advanced" }> & {
      readonly observedAt: number
    })

const NO_PHASE_ADVANCED: PhaseAdvanced = { kind: "none" }

/**
 * {@link ProgressNudge} を1つ作る。セッション1つに1つ。
 * `silence` は、最後に描いたセリフ（か差し込み・委譲の始まり）から差し込むまでの黙りの間。「しない」なら黙りでは差し込まない。
 */
export function createProgressNudge(silence: ProgressNudgeSilence): ProgressNudge {
  const silenceMs = progressNudgeSilenceMs(silence)
  let delegates: ReadonlySet<TaskId> = new Set()
  let shells: ReadonlySet<TaskId> = new Set()
  let silentSince = 0
  let latest: LatestSummary = { kind: "none" }
  let inTurn = false
  let phaseAdvanced: PhaseAdvanced = NO_PHASE_ADVANCED
  // レーンのタスクの ID ごとの、預けている最新の1通。
  let laneAdvanced: ReadonlyMap<string, PhaseAdvanced> = new Map()

  const advancedTimes = (): readonly number[] =>
    [phaseAdvanced, ...laneAdvanced.values()].flatMap((advanced) =>
      advanced.kind === "phase-advanced" ? [advanced.observedAt] : [],
    )
  const clearAdvanced = (): void => {
    phaseAdvanced = NO_PHASE_ADVANCED
    laneAdvanced = new Map()
  }
  const waitingOnShellsOnly = (): boolean => shells.size > 0 && delegates.size === 0
  const due = (): ProgressNudgeDue => {
    if (inTurn) {
      return { kind: "none" }
    }
    const silent =
      silenceMs !== undefined &&
      ((delegates.size > 0 && latest.kind === "fresh") || waitingOnShellsOnly())
    const silentAt = silentSince + (silenceMs ?? 0)
    const advanced = advancedTimes()
    if (advanced.length > 0) {
      const earliest = Math.min(...advanced)
      return { kind: "at", at: silent ? Math.min(silentAt, earliest) : earliest }
    }
    return silent ? { kind: "at", at: silentAt } : { kind: "none" }
  }
  return {
    observe: (event, at) => {
      switch (event.kind) {
        case "background-tasks-changed": {
          const idsOf = (kind: "agent" | "shell"): ReadonlySet<TaskId> =>
            new Set(event.tasks.filter((task) => task.kind === kind).map((task) => task.taskId))
          const nextDelegates = idsOf("agent")
          const nextShells = idsOf("shell")
          if (delegates.size + shells.size === 0 && nextDelegates.size + nextShells.size > 0) {
            silentSince = at
          }
          if (nextDelegates.size === 0) {
            latest = { kind: "none" }
          }
          if (event.tasks.length === 0) {
            clearAdvanced()
          }
          delegates = nextDelegates
          shells = nextShells
          return
        }
        case "delegate-progress":
          if (delegates.has(event.taskId)) {
            latest = { kind: "fresh", text: event.summary }
          }
          return
        case "delegate-returned": {
          const advanced = advancedBy(event.handback, at)
          if (advanced.kind === "phase-advanced") {
            phaseAdvanced = advanced
          }
          return
        }
        case "lane-returned": {
          const advanced = advancedBy(event.handback, at)
          if (advanced.kind === "phase-advanced") {
            laneAdvanced = new Map([...laneAdvanced, [event.lane.taskId, advanced]])
          }
          return
        }
        case "speech":
          silentSince = at
          latest = { kind: "none" }
          clearAdvanced()
          return
        case "request":
        case "aside":
        case "turn-started":
        case "turn-resumed":
        case "progress-nudged":
          inTurn = true
          return
        case "turn-finished":
          inTurn = false
          return
        case "session-ended":
          delegates = new Set()
          shells = new Set()
          latest = { kind: "none" }
          clearAdvanced()
          inTurn = false
          return
        default:
          return
      }
    },
    due,
    take: (at) => {
      const scheduled = due()
      if (scheduled.kind === "none" || at < scheduled.at) {
        return { kind: "none" }
      }
      if (laneAdvanced.size > 0) {
        const main = phaseAdvanced
        const advances = [
          ...(main.kind === "phase-advanced" ? [phaseOf(main)] : []),
          ...[...laneAdvanced].flatMap(([taskId, advanced]) =>
            advanced.kind === "phase-advanced" ? [{ taskId, ...phaseOf(advanced) }] : [],
          ),
        ]
        clearAdvanced()
        silentSince = at
        return { kind: "lanes-advanced", advances }
      }
      if (phaseAdvanced.kind === "phase-advanced") {
        const advanced = phaseOf(phaseAdvanced)
        phaseAdvanced = NO_PHASE_ADVANCED
        silentSince = at
        return { kind: "phase-advanced", ...advanced }
      }
      if (latest.kind === "none") {
        if (!waitingOnShellsOnly()) {
          return { kind: "none" }
        }
        silentSince = at
        return { kind: "shell-wait", count: shells.size }
      }
      const summary = latest.text
      latest = { kind: "none" }
      silentSince = at
      return { kind: "nudge", summary }
    },
  }
}

const PROGRESS_OPEN = "<tsukumo-progress>"
const PROGRESS_CLOSE = "</tsukumo-progress>"

/** 包みの全体。前後の空白だけを許し、包みの外に字があれば差し込みとして読まない。 */
const PROGRESS_PROMPT = /^<tsukumo-progress>\n?[\s\S]*?\n?<\/tsukumo-progress>$/

const PROGRESS_NOTE =
  "tsukumo の差し込み。委譲先の進み。`speak` を 1 回で言い直し、`report` は呼ばない"

const BACKGROUND_WAIT_NOTE =
  "tsukumo の差し込み。バックグラウンドの Bash の待ち。`speak` を 1 回で、待っている様子を知らせ、`report` は呼ばない"

const STEP_LIMIT_NOTE =
  "tsukumo の差し込み。1 ターンのツール呼び出しが多い。`speak` を 1 回で、いまの様子を知らせ、`report` は呼ばない"

const PHASE_ADVANCED_NOTE =
  "tsukumo の差し込み。委譲先のフェーズが進んだ。`speak` を 1 回で言い直し、`report` は呼ばない"

/** 取り出した差し込みを、種類に応じてメインへ送る文面にする。`bandPosition` は帯の今の位置（無ければ空）。 */
export function progressNudgeSendText(taken: ProgressNudgeSend, bandPosition: string): string {
  switch (taken.kind) {
    case "nudge":
      return progressNudgePromptText(taken.summary)
    case "shell-wait":
      return backgroundWaitPromptText(taken.count)
    case "phase-advanced":
      return wrapProgress(
        PHASE_ADVANCED_NOTE,
        [...advanceLines(taken, ""), ...bandLines(bandPosition)].join("\n"),
      )
    case "lanes-advanced":
      return wrapProgress(
        PHASE_ADVANCED_NOTE,
        [
          ...taken.advances.flatMap((advance) =>
            advanceLines(advance, advance.taskId === undefined ? "" : `${advance.taskId}: `),
          ),
          ...bandLines(bandPosition),
        ].join("\n"),
      )
  }
}

/** 歩数の上限を超えたことを、メインへ送る文面に包む。 */
export function stepLimitPromptText(limit: number): string {
  return wrapProgress(STEP_LIMIT_NOTE, `${limit} 回を超えた`)
}

/** transcript の `user` の文面が差し込みの包みか。入力の記録（`InputLedger`）の無い入力を、組み直しが利用者の依頼と見分ける手がかり。 */
export function isProgressNudgePrompt(raw: string): boolean {
  return PROGRESS_PROMPT.test(raw.trim())
}

/** 差し込む要約を、メインへ送る文面に包む。 */
function progressNudgePromptText(summary: string): string {
  return wrapProgress(PROGRESS_NOTE, summary)
}

/** 要約の無いバックグラウンド Bash の待ちを、件数だけの事実でメインへ送る文面に包む。 */
function backgroundWaitPromptText(count: number): string {
  return wrapProgress(BACKGROUND_WAIT_NOTE, `バックグラウンドの Bash を ${count} 件待っている`)
}

/** 返却が帯を動かしたなら進んだフェーズ。`stopped` と位置の無い返却は動かさないので `none`。 */
function advancedBy(handback: DelegateReturn, observedAt: number): PhaseAdvanced {
  if (handback.kind === "stopped" || handback.position.kind === "unplaced") {
    return NO_PHASE_ADVANCED
  }
  const done = handback.kind === "phase-done"
  return {
    kind: "phase-advanced",
    phase: phasePositionText(handback.position),
    summary: done ? handback.summary : "",
    skipped: !done,
    observedAt,
  }
}

/** 進んだフェーズの行。`prefix` はレーンのタスクの ID を頭に置くときの `T-a: ` の形。 */
function advanceLines(advance: AdvancedPhase, prefix: string): readonly string[] {
  return [
    `${prefix}${advance.skipped ? `フェーズ ${advance.phase} は飛ばした` : `フェーズ ${advance.phase} が済んだ`}`,
    ...(advance.summary === "" ? [] : [`${prefix}まとめ: ${advance.summary}`]),
  ]
}

function bandLines(bandPosition: string): readonly string[] {
  return bandPosition === "" ? [] : [bandPosition]
}

/** 預かりから `observedAt` を除いた、進んだフェーズ。 */
function phaseOf({ phase, summary, skipped }: AdvancedPhase): AdvancedPhase {
  return { phase, summary, skipped }
}

function phasePositionText(
  position: Exclude<PhasePosition, { readonly kind: "unplaced" }>,
): string {
  return position.kind === "step" ? position.step : `${position.phase}/${position.count}`
}

function wrapProgress(note: string, body: string): string {
  return `${PROGRESS_OPEN}\n${note}\n${body}\n${PROGRESS_CLOSE}`
}
