// 依頼を送ってからの経過（進行中）・所要（終わったあと）の語と字。
//
// ターンが終わっていても `backgroundTasks` が残っている間は「経過」のまま数え続け、残っていないターンの終わりで初めてその時刻に止まる。

import { formatElapsed, formatMinutesSeconds } from "../utils/elapsed-time.ts"
import type { TurnProgress } from "./turn-progress.ts"

const ELAPSED_LABEL = "経過"
export const FINISHED_LABEL = "所要"
/** 失敗で終わったターンの経過時間に添える字（「所要」の代わり）。 */
const FAILED_LABEL = "失敗"

/** 依頼を送ってから、まだ数え続けているか。ターンが終わっていてもバックグラウンドタスクが残っている間は数える。 */
export function isTurnCounting(turn: TurnProgress, backgroundTaskCount: number): boolean {
  return turn.kind === "running" || (turn.kind === "finished" && backgroundTaskCount > 0)
}

/** 経過時間に添える字。{@link isTurnCounting} の間は「経過」、そうでなければ「所要」・「失敗」。 */
export function turnElapsedLabel(turn: TurnProgress, backgroundTaskCount: number): string {
  if (turn.kind !== "finished" || backgroundTaskCount > 0) {
    return ELAPSED_LABEL
  }
  return turn.ending.kind === "failed" ? FAILED_LABEL : FINISHED_LABEL
}

/**
 * 経過（進行中）・所要（終わったあと）として出す文字列。まだ一度も依頼が無ければ `-`。
 * `now` を使うのは {@link isTurnCounting} の間だけで、数え終わったターンは終わった時刻で固定される。
 */
export function turnElapsedText(
  turn: TurnProgress,
  backgroundTaskCount: number,
  now: number,
): string {
  return elapsedTextAt(turnElapsedOriginOf(turn, backgroundTaskCount), now)
}

/**
 * 経過の字を組む起点。`counting` は数えているあいだ（字は時計で変わる）、`settled` は数え終えて終えた時刻で固定された経過。
 * 字は起点と時計から {@link elapsedTextAt} で組むので、起点を持つ側は毎秒組み直さずに済む。
 */
export type TurnElapsedOrigin =
  | { readonly kind: "idle" }
  | { readonly kind: "counting"; readonly startedAt: number }
  | { readonly kind: "settled"; readonly startedAt: number; readonly settledAt: number }

export function turnElapsedOriginOf(
  turn: TurnProgress,
  backgroundTaskCount: number,
): TurnElapsedOrigin {
  if (turn.kind === "idle") {
    return { kind: "idle" }
  }
  return turn.kind === "finished" && backgroundTaskCount === 0
    ? { kind: "settled", startedAt: turn.startedAt, settledAt: turn.finishedAt }
    : { kind: "counting", startedAt: turn.startedAt }
}

/** 起点と `now` から組む経過の字。`now` を使うのは `counting` のときだけ。まだ一度も依頼が無ければ `-`。 */
export function elapsedTextAt(origin: TurnElapsedOrigin, now: number): string {
  switch (origin.kind) {
    case "idle":
      return "-"
    case "counting":
      return formatElapsed(secondsBetween(origin.startedAt, now))
    case "settled":
      return formatElapsed(secondsBetween(origin.startedAt, origin.settledAt))
  }
}

/**
 * {@link turnElapsedText} と同じ経過を、狭い画面の頭に出す「20:03」（1時間を超えたら「1:02:03」）の形にする。
 * まだ一度も依頼が無ければ `-`。
 */
export function turnElapsedClock(
  turn: TurnProgress,
  backgroundTaskCount: number,
  now: number,
): string {
  if (turn.kind === "idle") {
    return "-"
  }
  const totalSeconds = turnElapsedSeconds(turn, backgroundTaskCount, now)
  const hours = Math.floor(totalSeconds / 3600)
  if (hours === 0) {
    return formatMinutesSeconds(totalSeconds)
  }
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const secondsText = String(totalSeconds % 60).padStart(2, "0")
  return `${String(hours)}:${String(minutes).padStart(2, "0")}:${secondsText}`
}

/** 経過を数え終える時刻（エポックミリ秒）。{@link isTurnCounting} の間は `now`、数え終わったターンは終わった時刻。 */
export function turnCountedUntil(
  turn: TurnProgress,
  backgroundTaskCount: number,
  now: number,
): number {
  return turn.kind === "finished" && backgroundTaskCount === 0 ? turn.finishedAt : now
}

function secondsBetween(from: number, until: number): number {
  return Math.max(0, Math.floor((until - from) / 1000))
}

/** 依頼を送ってからの秒。数え終わったターンは終わった時刻で固定される。 */
function turnElapsedSeconds(
  turn: Exclude<TurnProgress, { readonly kind: "idle" }>,
  backgroundTaskCount: number,
  now: number,
): number {
  const until = turnCountedUntil(turn, backgroundTaskCount, now)
  return secondsBetween(turn.startedAt, until)
}
