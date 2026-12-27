// 夜間のチェーンのコミットを計画と突き合わせ、朝に取り込む順を決定する。
// 順序の正典は docs/workflow/night-cloud.md「朝の取り込み」。

import { sortBy } from "remeda"

import type { NightPlanChain } from "./night-plan.ts"

export type NightCommit = {
  readonly sha: string
  readonly subject: string
  /** トレーラー `Night-Status` の値。無ければ空文字列。 */
  readonly status: string
}

/** push されたチェーンのブランチ。 */
export type NightBranch = {
  /** 計画の基点を含むか。含まなければ、基点より古い位置から分岐している。 */
  readonly startsAtBase: boolean
  /** 基点より後のコミット。古い順。 */
  readonly commits: readonly NightCommit[]
}

type NightTaskCommit = { readonly id: string; readonly sha: string }

export type NightChainReading = {
  /** 取り込むタスク。コミットの順。 */
  readonly takes: readonly NightTaskCommit[]
  readonly stopped: readonly NightTaskCommit[]
  /** `main` に取り込み済みのタスク。 */
  readonly landed: readonly string[]
  readonly problems: readonly string[]
}

/** `branch` が undefined なら、チェーンは push されていない。 */
export function readNightChain(
  { tasks }: NightPlanChain,
  branch: NightBranch | undefined,
  landedIds: ReadonlySet<string>,
): NightChainReading {
  const ids = tasks.map(({ id }) => id)
  const landed = ids.filter((id) => landedIds.has(id))
  if (branch === undefined) {
    return {
      takes: [],
      stopped: [],
      landed,
      problems: [`push されていない（${ids.join("・")}）`],
    }
  }

  const identified = branch.commits.map((commit) => ({
    ...commit,
    id: ids.find((id) => commit.subject.startsWith(`${id}:`)),
  }))
  // 再開して完了したタスクの停止のコミットは、ブランチに残っていても判定に使わない。
  const commits = identified.filter(
    ({ id, status }, index) =>
      id === undefined ||
      status !== "stopped" ||
      !identified.slice(index + 1).some((later) => later.id === id && later.status === "done"),
  )
  const pending = (status: string): NightTaskCommit[] =>
    commits.flatMap(({ id, sha, status: actual }) =>
      id === undefined || landedIds.has(id) || actual !== status ? [] : [{ id, sha }],
    )
  return {
    takes: pending("done"),
    stopped: pending("stopped"),
    landed,
    problems: [
      ...(branch.startsAtBase ? [] : ["計画の基点から分岐していない"]),
      ...commits.flatMap(({ id, sha, subject, status }) => {
        if (id === undefined) return [`計画に無いコミット ${sha}「${subject}」`]
        return status === "done" || status === "stopped"
          ? []
          : [`Night-Status が done でも stopped でもないコミット ${sha}「${subject}」`]
      }),
      ...ids.flatMap((id) => {
        const count = commits.filter((commit) => commit.id === id).length
        if (count === 0) return [`${id} のコミットが無い`]
        return count === 1 ? [] : [`${id} のコミットが${count}件ある`]
      }),
    ],
  }
}

/** コンフリクトの無いチェーンを先に置いて、1列に並べる。チェーンの中の順は変えない。 */
export function orderNightTakes<T extends { readonly conflicts: readonly string[] }>(
  chains: readonly (readonly T[])[],
): T[] {
  return sortBy(chains, (chain) =>
    chain.some(({ conflicts }) => conflicts.length > 0) ? 1 : 0,
  ).flat()
}
