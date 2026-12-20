// 新しい作業ツリーの置き場の親の決め方を、作業ツリーの並びの組み合わせの表で検証する。外の世界に触らない。

import { describe, expect, test } from "vitest"

import type { RepositoryWorktrees } from "../../../scripts/hub/room-group.ts"
import {
  type CreationChoices,
  creationChoiceOf,
  worktreeParent,
} from "../../../scripts/hub/worktree-create.ts"

const MAIN = "/架空/本体/repo"
const MAIN_PARENT = "/架空/本体"
const W = "/架空/W"
const V = "/架空/V"

function worktreesOf(paths: readonly string[]): readonly { readonly path: string }[] {
  return [MAIN, ...paths].map((path) => ({ path }))
}

const CHOICES = {
  localBranches: ["main"],
  remoteBranches: ["main"],
  hasOrigin: true,
  defaultBranch: "main",
  hasLockfile: true,
} satisfies CreationChoices

/** 本体 `/架空/本体/<リポジトリ名>` と、`W` の下の作業ツリー `names` を並べたリポジトリ。 */
function repositoryOf(repositoryName: string, names: readonly string[]): RepositoryWorktrees {
  return {
    repository: { name: repositoryName, path: `~/架空/${repositoryName}` },
    worktrees: [`/架空/本体/${repositoryName}`, ...names.map((name) => `${W}/${name}`)].map(
      (path) => ({ path, cwds: [] }),
    ),
  }
}

const TSUKUMO_SERIES = ["tsukumo-2", "tsukumo-3", "tsukumo-4", "tsukumo-5"]

describe("worktreeParent", () => {
  test.each([
    ["並びが1つの親に並ぶ", "repo", [`${W}/repo-2`, `${W}/repo-3`], W],
    ["本体のほかに作業ツリーが無い", "repo", [], MAIN_PARENT],
    [
      "リポジトリ名の基とほかの基が並ぶ",
      "repo",
      [`${W}/repo-2`, `${W}/gh-3342`, `${W}/gh-3343`, `${W}/gh-3344`],
      W,
    ],
    ["リポジトリ名と違う基だけが並ぶ", "Git-Bulk-Maestro", [`${W}/gbm-1`, `${W}/gbm-2`], W],
    ["並びが2つの親に分かれる", "repo", [`${W}/repo-2`, `${V}/repo-3`, `${V}/repo-4`], V],
    ["並びの数が同じ2つの親", "repo", [`${W}/repo-2`, `${V}/repo-3`], V],
    ["番号の無い作業ツリーだけ", "repo", [`${W}/feature`], MAIN_PARENT],
  ] as const)("%s（%s）なら %s の下", (_name, repositoryName, paths, expected) => {
    expect(worktreeParent(repositoryName, worktreesOf(paths))).toBe(expected)
  })
})

describe("creationChoiceOf", () => {
  const tsukumoSeries = { base: "tsukumo", min: 2, max: 5 }

  test.each([
    ["並びの次", "tsukumo", TSUKUMO_SERIES, [], [], "tsukumo-6", tsukumoSeries],
    ["本体のほかに作業ツリーが無い", "tsukumo", [], [], [], "tsukumo-2", undefined],
    [
      "リポジトリ名の基とほかの基が並ぶ",
      "tsukumo",
      [...TSUKUMO_SERIES, "gh-3342", "gh-3343"],
      [],
      [],
      "tsukumo-6",
      tsukumoSeries,
    ],
    [
      "リポジトリ名と違う基だけが並ぶ",
      "Git-Bulk-Maestro",
      ["gbm-1", "gbm-2"],
      [],
      [],
      "gbm-3",
      { base: "gbm", min: 1, max: 2 },
    ],
    ["数の同じ基が2つ並ぶ", "repo", ["a-1", "b-1"], [], [], "a-2", { base: "a", min: 1, max: 1 }],
    [
      "次の番号のブランチが既にある",
      "tsukumo",
      TSUKUMO_SERIES,
      ["tsukumo-6"],
      [],
      "tsukumo-7",
      tsukumoSeries,
    ],
    [
      "次の番号の置き場が既にある",
      "tsukumo",
      TSUKUMO_SERIES,
      [],
      [`${W}/tsukumo-6`],
      "tsukumo-7",
      tsukumoSeries,
    ],
    ["先頭が 0 の番号は並びに数えない", "tsukumo", ["tsukumo-02"], [], [], "tsukumo-2", undefined],
  ] as const)(
    "%s（リポジトリ名 %s）の既定の名前と並び",
    (_name, repositoryName, names, branches, places, expectedName, expectedSeries) => {
      const choice = creationChoiceOf(
        repositoryOf(repositoryName, names),
        { ...CHOICES, localBranches: ["main", ...branches] },
        (path) => places.some((place) => place === path),
      )

      expect(choice?.name).toBe(expectedName)
      expect(choice?.series).toEqual(expectedSeries)
    },
  )

  test("元にするブランチは既定を先頭に origin と手元を重ねずに並べ、置き場の親と依存の有無を持つ", () => {
    const choice = creationChoiceOf(
      repositoryOf("tsukumo", TSUKUMO_SERIES),
      {
        ...CHOICES,
        localBranches: ["main", "topic"],
        remoteBranches: ["main", "release"],
        defaultBranch: "release",
      },
      () => false,
    )

    expect(choice).toEqual({
      repository: { name: "tsukumo", path: "~/架空/tsukumo" },
      name: "tsukumo-6",
      series: tsukumoSeries,
      parent: W,
      branches: ["release", "main", "topic"],
      defaultBranch: "release",
      hasLockfile: true,
    })
  })

  test("既定のブランチがリポジトリに無ければ、並びの先頭のブランチを既定にする", () => {
    const choice = creationChoiceOf(
      repositoryOf("solo", []),
      { ...CHOICES, localBranches: ["trunk"], remoteBranches: [], hasOrigin: false },
      () => false,
    )

    expect(choice?.defaultBranch).toBe("trunk")
  })

  test("ブランチが1つも無いリポジトリは作れないので undefined", () => {
    expect(
      creationChoiceOf(
        repositoryOf("empty", []),
        { ...CHOICES, localBranches: [], remoteBranches: [] },
        () => false,
      ),
    ).toBeUndefined()
  })
})
