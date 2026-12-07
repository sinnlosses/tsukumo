// `pnpm run check` を同じ木で打ち直すときに、前回の記録からフェーズを飛ばす・E2E を落ちたファイルに絞る判定と、
// 走らせた結果から次の記録を組むこと、という概念1つを持つ。
// フェーズの鍵は名前と計画の引数（絞る前の args）で、飛ばすのは同じ木で通ったフェーズを1回だけ。

import { isDeepEqual } from "remeda"

import type { FailedFiles } from "./check-failure.ts"
import { E2E_BAIL_COUNT, type Stage } from "./check-stage.ts"

/** Playwright が前回の実行結果の記録から、前回落ちたテストだけを流す。 */
const LAST_FAILED_FLAG = "--last-failed"

/** `carried` は記録で飛ばしたフェーズか、落ちたファイルだけに絞って通したフェーズ。次の回は計画どおり流す。 */
export type RecordedResult = "passed" | "carried" | "failed"

export type RecordedStage = {
  readonly name: string
  /** 計画の引数（絞る前）。 */
  readonly args: readonly string[]
  readonly result: RecordedResult
  /** 次の回に前回落ちたテストだけに絞るか。打ち切られた回・落ちた記録の無いフェーズは絞らない。 */
  readonly retryLastFailed: boolean
  /** 落ちたテストの `<ファイル> > <テスト名>`。次の回で通ったら flaky として台帳に残す。 */
  readonly failedTests: readonly string[]
  /** その木で通ったテストの全数。数えないフェーズ・絞って通したフェーズ・落ちたフェーズは undefined（JSON には書かない）。 */
  readonly count?: number
}

export type CheckRecord = {
  /** 記録を取った作業ツリーの木の SHA。空なら記録が無い。 */
  readonly tree: string
  readonly stages: readonly RecordedStage[]
}

export const EMPTY_CHECK_RECORD = { tree: "", stages: [] } as const satisfies CheckRecord

export type PlannedStage =
  | { readonly kind: "run"; readonly planned: Stage }
  | { readonly kind: "skip"; readonly planned: Stage }
  | {
      readonly kind: "narrowed"
      readonly planned: Stage
      readonly run: Stage
    }

export type RerunPlan = {
  readonly stages: readonly PlannedStage[]
  /** 飛ばしたフェーズ・絞った E2E を知らせる行（無ければ空）。 */
  readonly notices: readonly string[]
}

/** 走らせたフェーズの結果。`failed` は JSON レポートを書かないフェーズでは空の列と 0。 */
export type StageRunResult = {
  readonly name: string
  readonly status: number
  /** 別のフェーズが落ちたため、走っている途中で止めたフェーズ。 */
  readonly stopped: boolean
  readonly failed: FailedFiles
  /** `parseFailedTests` の結果。 */
  readonly failedTests: readonly string[]
  /** `parsePassedTests` の結果。 */
  readonly passedTests: readonly string[]
}

/** 同じ木で前回落ちて今回通ったテスト。台帳の1行になる。 */
export type FlakyTest = { readonly stage: string; readonly test: string }

/** `--max-failures` が発火した回は、全件を見ていない。 */
export function isBailed(result: Pick<StageRunResult, "name" | "failed">): boolean {
  return result.name === "test:e2e" && result.failed.failedTestCount >= E2E_BAIL_COUNT
}

/** 記録の木が `tree` と違えば（記録が無ければ）空。飛ばしたフェーズ・止めたフェーズは見ない。 */
export function findFlakyTests(
  record: CheckRecord,
  tree: string,
  planned: readonly PlannedStage[],
  results: readonly StageRunResult[],
): readonly FlakyTest[] {
  if (record.tree === "" || record.tree !== tree) {
    return []
  }
  return planned.flatMap((entry): readonly FlakyTest[] => {
    const recorded = entry.kind === "skip" ? undefined : findRecorded(record, entry.planned)
    const result = results.find((candidate) => candidate.name === entry.planned.name)
    if (recorded?.result !== "failed" || result === undefined || result.stopped) {
      return []
    }
    return recorded.failedTests
      .filter((test) => result.passedTests.includes(test))
      .map((test) => ({ stage: entry.planned.name, test }))
  })
}

/** 台帳（JSON Lines）の1行。 */
export function formatLedgerLine(flaky: FlakyTest, tree: string, at: Temporal.Instant): string {
  return JSON.stringify({ at: at.toString(), tree, stage: flaky.stage, test: flaky.test })
}

/** 記録の木が `tree` と違えば、計画のフェーズをすべてそのまま流す。 */
export function planRerun(stages: readonly Stage[], record: CheckRecord, tree: string): RerunPlan {
  const sameTree = record.tree !== "" && record.tree === tree
  const planned = stages.map((stage): PlannedStage => {
    const recorded = sameTree ? findRecorded(record, stage) : undefined
    if (recorded?.result === "passed") {
      return { kind: "skip", planned: stage }
    }
    if (recorded?.result === "failed" && recorded.retryLastFailed) {
      return {
        kind: "narrowed",
        planned: stage,
        run: { ...stage, args: [...stage.args, LAST_FAILED_FLAG] },
      }
    }
    return { kind: "run", planned: stage }
  })
  return { stages: planned, notices: describeRerun(planned) }
}

/** 止めたフェーズと、走らなかったフェーズ（`results` に無いフェーズ）は記録に入れない。 */
export function nextRecord(
  previous: CheckRecord,
  tree: string,
  planned: readonly PlannedStage[],
  results: readonly StageRunResult[],
): CheckRecord {
  const stages = planned.flatMap((entry): readonly RecordedStage[] => {
    const key = { name: entry.planned.name, args: entry.planned.args }
    if (entry.kind === "skip") {
      return [
        {
          ...key,
          result: "carried",
          retryLastFailed: false,
          failedTests: [],
          count: previous.stages.find((recorded) => isSameStage(recorded, entry.planned))?.count,
        },
      ]
    }
    const result = results.find((candidate) => candidate.name === entry.planned.name)
    if (result === undefined || result.stopped) {
      return []
    }
    if (result.status === 0) {
      return [
        {
          ...key,
          result: entry.kind === "narrowed" ? "carried" : "passed",
          retryLastFailed: false,
          failedTests: [],
          count:
            entry.kind === "narrowed" || result.passedTests.length === 0
              ? undefined
              : result.passedTests.length,
        },
      ]
    }
    return [
      {
        ...key,
        result: "failed",
        retryLastFailed: canRetryLastFailed(result),
        failedTests: result.failedTests,
        count: undefined,
      },
    ]
  })
  return { tree, stages }
}

function findRecorded(record: CheckRecord, stage: Stage) {
  return record.stages.find((recorded) => isSameStage(recorded, stage))
}

function isSameStage(recorded: RecordedStage, stage: Stage): boolean {
  return recorded.name === stage.name && isDeepEqual(recorded.args, stage.args)
}

/** bail が発火した回は、打ち切られたファイルが通ったと書かれるので絞らない。 */
function canRetryLastFailed(result: StageRunResult): boolean {
  return result.name === "test:e2e" && !isBailed(result) && result.failed.files.length > 0
}

function describeRerun(planned: readonly PlannedStage[]): readonly string[] {
  const skipped = planned
    .filter((entry) => entry.kind === "skip")
    .map((entry) => entry.planned.name)
  const narrowed = planned.some((entry) => entry.kind === "narrowed")
  return [
    ...(skipped.length > 0
      ? [`同じ木で前回通ったフェーズを飛ばす（次の回は流す）: ${skipped.join(", ")}`]
      : []),
    ...(narrowed ? [`E2E は同じ木で前回落ちたテストだけ流す（${LAST_FAILED_FLAG}）`] : []),
  ]
}
