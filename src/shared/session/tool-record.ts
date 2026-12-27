// ツールの記録（`SessionRecord` の `tool`）を、結果とバックグラウンドの完了の知らせが届くたびに更新する畳み込みと、記録からの所要時間・コマンドの読み取り。

import { isPlainObject } from "remeda"

import type { MeasuredTime } from "../utils/elapsed-time.ts"
import {
  type BackgroundEnd,
  type RecordTime,
  recordTimeAt,
  type SessionRecord,
  type ToolRunStatus,
} from "./session-record.ts"
import type { SessionState } from "./session-state.ts"

export type ToolRecord = Extract<SessionRecord, { readonly kind: "tool" }>

type ToolResult = Extract<ToolRunStatus, { readonly kind: "finished" }>["result"]

/** 所要時間を測るのに要る、ツール1件の始まり・終わり・バックグラウンドの完了。 */
type TimedToolRun = {
  readonly startedAt: RecordTime
  readonly status:
    | { readonly kind: "running" }
    | { readonly kind: "finished" | "done" | "failed"; readonly finishedAt: RecordTime }
  readonly backgroundEnd: BackgroundEnd
}

/**
 * ツール1件の所要時間。実行中、または開始・終了のどちらかが `restored`（前のセッションから読み戻したもの）なら `unknown`。
 * バックグラウンドで走らせた Bash の終了は完了の知らせの時刻で（{@link BackgroundEnd}）、知らせが届いていなければ `unknown`。
 */
export function toolDuration(run: TimedToolRun): MeasuredTime {
  if (run.status.kind === "running" || run.backgroundEnd.kind === "awaiting") {
    return { kind: "unknown" }
  }
  const finishedAt =
    run.backgroundEnd.kind === "notified" ? run.backgroundEnd.at : run.status.finishedAt
  const startAt = recordTimeAt(run.startedAt)
  const finishAt = recordTimeAt(finishedAt)
  return startAt === undefined || finishAt === undefined
    ? { kind: "unknown" }
    : { kind: "known", milliseconds: finishAt - startAt }
}

/** Bash の入力（外来の値）から、打ったコマンドの文字列を取り出す。読めなければ空文字。 */
export function bashCommandOf(input: unknown): string {
  return isPlainObject(input) && typeof input["command"] === "string" ? input["command"] : ""
}

/**
 * ツール1件の結果を記録に合わせる。対応する `tool_use` が見つからないときは何もしない（対応が取れない結果を作らない）。
 * `result` が `failed` のときは `lastToolFailureAt` に `at` を打つ。
 */
export function finishTool(
  state: SessionState,
  toolUseId: string,
  result: ToolResult,
  at: number,
): SessionState {
  const index = state.records.findIndex(
    (record) => record.kind === "tool" && record.toolUseId === toolUseId,
  )
  const record = index === -1 ? undefined : state.records[index]
  if (record === undefined || record.kind !== "tool") {
    return state
  }

  return {
    ...state,
    records: [
      ...state.records.slice(0, index),
      { ...record, status: { kind: "finished", finishedAt: { kind: "stamped", at }, result } },
      ...state.records.slice(index + 1),
    ],
    lastToolFailureAt: result.kind === "failed" ? at : state.lastToolFailureAt,
  }
}

/** `run_in_background` が true の Bash か（`input` は外来の値）。 */
export function runsInBackground(name: string, input: unknown): boolean {
  return name === "Bash" && isPlainObject(input) && input["run_in_background"] === true
}

/** 同じ `toolUseId` の記録が完了の知らせを待っていれば `notified` にする。前景の記録・知らない id・2回目の知らせでは姿を変えない。 */
export function notifyBackgroundEnd(
  state: SessionState,
  toolUseId: string,
  at: number,
): SessionState {
  const index = state.records.findIndex(
    (record) => record.kind === "tool" && record.toolUseId === toolUseId,
  )
  const record = index === -1 ? undefined : state.records[index]
  if (record === undefined || record.kind !== "tool" || record.backgroundEnd.kind !== "awaiting") {
    return state
  }

  return {
    ...state,
    records: [
      ...state.records.slice(0, index),
      { ...record, backgroundEnd: { kind: "notified", at: { kind: "stamped", at } } },
      ...state.records.slice(index + 1),
    ],
  }
}
