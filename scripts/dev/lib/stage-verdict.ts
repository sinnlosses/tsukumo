// `pnpm run check` の出力の最後に出す `STAGE<TAB><フェーズ名><TAB><値>` の4値を、フェーズの結果から決める。
// 書式は `vendor/tsukumo-plugins/check.sh` の `emit_stages` と同じ。

export type StageVerdict = "pass" | "fail" | "unobserved" | "blocked"

/** 走ったフェーズの結果。`selectedTestCount` は JSON レポートを読めたフェーズの選ばれたテストの数で、読めない・書かないフェーズは `undefined`。 */
export type RanStage = {
  readonly name: string
  readonly status: number
  readonly stopped: boolean
  readonly lockTimedOut: boolean
  readonly selectedTestCount?: number
}

/** E2E の入口が全件の門で止まるときの終了コード。 */
const E2E_REFUSED_EXIT_CODE = 2

export function ranStageVerdict(stage: RanStage): StageVerdict {
  if (stage.stopped) {
    return "unobserved"
  }
  if (stage.lockTimedOut || (stage.name === "test:e2e" && stage.status === E2E_REFUSED_EXIT_CODE)) {
    return "blocked"
  }
  if (stage.status !== 0) {
    return "fail"
  }
  return stage.selectedTestCount === 0 ? "unobserved" : "pass"
}

export type NamedVerdict = { readonly name: string; readonly verdict: StageVerdict }

/**
 * `universe`（全フェーズの名前の並び）の順に、計画に入ったフェーズはその値、計画で落としたフェーズは `unobserved` にする。
 * `universe` に無い計画のフェーズ（文書の検査など）は、計画の順で後ろに足す。
 */
export function withDroppedStages(
  universe: readonly string[],
  planned: readonly NamedVerdict[],
): readonly NamedVerdict[] {
  const inUniverse = universe.map(
    (name): NamedVerdict =>
      planned.find((stage) => stage.name === name) ?? { name, verdict: "unobserved" },
  )
  return [...inUniverse, ...planned.filter((stage) => !universe.includes(stage.name))]
}

/** フェーズの順に1フェーズ1行の `STAGE` 行にする。`bailed` に挙げたフェーズは、その行の次に値 `bailed` の行を足す。 */
export function formatStageLines(
  stages: readonly NamedVerdict[],
  bailed: readonly string[],
): readonly string[] {
  return stages.flatMap((stage) => [
    `STAGE\t${stage.name}\t${stage.verdict}`,
    ...(bailed.includes(stage.name) ? [`STAGE\t${stage.name}\tbailed`] : []),
  ])
}
