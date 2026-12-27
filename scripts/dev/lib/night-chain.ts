// 夜間のクラウドに渡すタスクを、チェーン（名指すファイルが重なるタスクを1本のブランチに積む並び）に組む。
// 組み方と除外の理由の正典は docs/workflow/night-cloud.md「夜の引き渡し」。

/** 渡すかを判定するタスク1件。 */
export type NightCandidate = {
  readonly id: string
  readonly summary: string
  /** 本文の `### 名指すファイル` のパス。ディレクトリは、その下の全ファイルを指す。 */
  readonly paths: readonly string[]
  /** 作業先が別のリポジトリのときだけ、その名前。 */
  readonly workRepository?: string
}

export type NightChainLimit = {
  /** 全チェーンの合計の件数。 */
  readonly tasks: number
  readonly chains: number
  /** 1チェーンの件数。 */
  readonly chainLength: number
}

type NightChain = readonly NightCandidate[]

export type NightChainPlan = {
  readonly chains: readonly NightChain[]
  readonly skipped: readonly { readonly id: string; readonly reason: string }[]
}

/** `vendor/tsukumo-plugins/skills/task-model/WORKFLOW.md` の「harness の面」の表の写し。 */
const HARNESS_PATHS = [
  "CLAUDE.md",
  "AGENTS.md",
  ".claude/rules",
  "docs/workflow.md",
  "skills",
  ".tw/config.toml",
  "scripts/hook",
] as const

/** ADR の番号は `main` に入った順に決まるので、並行のチェーンで足すと重複する。 */
const ADR_DIRECTORY = "docs/architecture/adr"

/** 候補を渡された順に1件ずつ見て、チェーンに積むか見送る。 */
export function planNightChains(
  candidates: readonly NightCandidate[],
  limit: NightChainLimit,
): NightChainPlan {
  return candidates.reduce<NightChainPlan>((plan, candidate) => place(plan, candidate, limit), {
    chains: [],
    skipped: [],
  })
}

function place(
  plan: NightChainPlan,
  candidate: NightCandidate,
  limit: NightChainLimit,
): NightChainPlan {
  const skip = (reason: string): NightChainPlan => ({
    ...plan,
    skipped: [...plan.skipped, { id: candidate.id, reason }],
  })

  const exclusion = exclusionReason(candidate)
  if (exclusion !== undefined) return skip(exclusion)
  if (plan.chains.flat().length >= limit.tasks) return skip(`合計の上限（${limit.tasks}件）`)

  const overlapping = plan.chains.filter((chain) =>
    chain.some((task) => pathsOverlap(task.paths, candidate.paths)),
  )
  const [target, ...others] = overlapping
  if (target === undefined) {
    return plan.chains.length >= limit.chains
      ? skip(`チェーンの上限（${limit.chains}本）`)
      : { ...plan, chains: [...plan.chains, [candidate]] }
  }
  if (others.length > 0) {
    const heads = overlapping.flatMap((chain) => chain.slice(0, 1).map(({ id }) => id))
    return skip(`${overlapping.length}本のチェーンと重なる（${heads.join("・")}）`)
  }
  if (target.length >= limit.chainLength) return skip(`1チェーンの上限（${limit.chainLength}件）`)
  return {
    ...plan,
    chains: plan.chains.map((chain) => (chain === target ? [...chain, candidate] : chain)),
  }
}

function exclusionReason({ workRepository, paths }: NightCandidate): string | undefined {
  if (workRepository !== undefined) return `作業先が別のリポジトリ（${workRepository}）`
  if (paths.length === 0) return "名指すファイルが無い"
  const harness = paths.find((path) => HARNESS_PATHS.some((area) => isInside(path, area)))
  if (harness !== undefined) return `harness の面を名指す（${harness}）`
  const adr = paths.find((path) => isInside(path, ADR_DIRECTORY))
  return adr === undefined ? undefined : `ADR を名指す（${adr}）`
}

function pathsOverlap(left: readonly string[], right: readonly string[]): boolean {
  return left.some((a) => right.some((b) => isInside(a, b) || isInside(b, a)))
}

/** `path` が `area` そのものか、その下にあるか。末尾の `/` の有無は区別しない。 */
function isInside(path: string, area: string): boolean {
  return `${withoutTrailingSlash(path)}/`.startsWith(`${withoutTrailingSlash(area)}/`)
}

function withoutTrailingSlash(path: string): string {
  return path.replace(/\/$/, "")
}
