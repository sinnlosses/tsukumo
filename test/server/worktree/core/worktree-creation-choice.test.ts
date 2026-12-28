import { describe, expect, it } from "vitest"

import {
  creationChoiceOf,
  type CreationFacts,
  type CreationMaterial,
  creationRefusalOf,
  type PlacedWorktree,
  worktreeParentOf,
} from "../../../../src/server/worktree/core/worktree-creation-choice.ts"

const MAIN_PARENT = "/架空/本体"
const W = "/架空/W"
const V = "/架空/V"

/** 本体のチェックアウトを先頭に、`<親>/<名前>` の作業ツリーを並べる。 */
function worktreesOf(
  repositoryName: string,
  paths: readonly (readonly [directory: string, name: string])[],
): readonly PlacedWorktree[] {
  return [
    { directory: MAIN_PARENT, name: repositoryName },
    ...paths.map(([directory, name]) => ({ directory, name })),
  ]
}

function materialOf(
  repositoryName: string,
  names: readonly string[],
  overrides: Partial<CreationMaterial> = {},
): CreationMaterial {
  return {
    repository: { name: repositoryName, path: `${MAIN_PARENT}/${repositoryName}` },
    worktrees: worktreesOf(
      repositoryName,
      names.map((name) => [W, name]),
    ),
    branches: { local: ["main"], remote: ["main"], defaultBranch: "main" },
    takenNames: [],
    hasLockfile: true,
    ...overrides,
  }
}

describe("worktreeParentOf", () => {
  it.each([
    { name: "並びが1つの親に並ぶ", paths: [[W, "repo-2"] as const], parent: W },
    { name: "本体のほかに作業ツリーが無い", paths: [], parent: MAIN_PARENT },
    { name: "番号の無い作業ツリーだけ", paths: [[W, "feature"] as const], parent: MAIN_PARENT },
    {
      name: "リポジトリ名の基と、数の多いほかの基が並ぶ",
      paths: [[W, "repo-2"] as const, [V, "gh-1"] as const, [V, "gh-2"] as const],
      parent: W,
    },
    {
      name: "並びが2つの親に分かれる",
      paths: [[W, "repo-5"] as const, [V, "repo-3"] as const, [V, "repo-4"] as const],
      parent: V,
    },
    {
      name: "並びの数が同じ2つの親",
      paths: [[W, "repo-2"] as const, [V, "repo-3"] as const],
      parent: V,
    },
  ])("$name なら $parent の下", ({ paths, parent }) => {
    expect(worktreeParentOf("repo", worktreesOf("repo", paths))).toBe(parent)
  })
})

describe("creationChoiceOf", () => {
  it.each([
    {
      name: "並びの次の番号",
      material: materialOf("repo", ["repo-2", "repo-3", "gh-3342"]),
      choice: { name: "repo-4", series: { base: "repo", min: 2, max: 3 } },
    },
    {
      name: "並びが無ければ2番",
      material: materialOf("repo", ["repo-02"]),
      choice: { name: "repo-2", series: undefined },
    },
    {
      name: "リポジトリ名と違う基の並びの次",
      material: materialOf("Git-Bulk-Maestro", ["gbm-1", "gbm-2"]),
      choice: { name: "gbm-3", series: { base: "gbm", min: 1, max: 2 } },
    },
    {
      name: "ブランチか置き場と重なる番号を飛ばす",
      material: materialOf("repo", ["repo-2"], {
        branches: { local: ["main", "repo-3"], remote: [], defaultBranch: "main" },
        takenNames: ["repo-4"],
      }),
      choice: { name: "repo-5", series: { base: "repo", min: 2, max: 2 } },
    },
  ])("既定の名前は、$name", ({ material, choice }) => {
    expect(creationChoiceOf(material)).toMatchObject(choice)
  })

  it("元にできるブランチは、既定を先頭に origin と手元を重ねずに並べる", () => {
    const branches = {
      local: ["main", "topic"],
      remote: ["main", "release"],
      defaultBranch: "release",
    }

    expect(creationChoiceOf(materialOf("repo", [], { branches }))?.branches).toEqual([
      "release",
      "main",
      "topic",
    ])
  })

  it("既定のブランチが無ければ並びの先頭を既定にし、ブランチが1つも無ければ作れない", () => {
    const withBranches = (local: readonly string[]) =>
      creationChoiceOf(
        materialOf("repo", [], { branches: { local, remote: [], defaultBranch: "main" } }),
      )

    expect(withBranches(["trunk"])?.branches).toEqual(["trunk"])
    expect(withBranches([])).toBeUndefined()
  })
})

describe("creationRefusalOf", () => {
  const request = {
    repository: "/架空/本体",
    name: "本体-2",
    branch: "本体-2",
    base: "main",
    install: false,
    startSession: true,
  }
  const facts = {
    nameUsable: true,
    branchUsable: true,
    branches: { local: ["main"], remote: ["release"], defaultBranch: "main" },
    worktreeNames: ["本体"],
    place: "/架空/本体-2",
    placeExists: false,
  } satisfies CreationFacts

  it("名前・ブランチ名・元のブランチが使えれば受ける", () => {
    expect(creationRefusalOf({ ...request, base: "release" }, facts)).toBeUndefined()
  })

  it.each([
    { reason: "名前に使えない字がある: a/b", request: { name: "a/b" }, facts: {} },
    { reason: "名前に使えない字がある: 本体-2", request: {}, facts: { nameUsable: false } },
    {
      reason: "ブランチ名に使えない字がある: 本体-2",
      request: {},
      facts: { branchUsable: false, branches: undefined },
    },
    {
      reason: "リポジトリのブランチを読めなかった",
      request: {},
      facts: { branches: undefined },
    },
    { reason: "元にするブランチが無い: 無い", request: { base: "無い" }, facts: {} },
    { reason: "ブランチが既にある: main", request: { branch: "main" }, facts: {} },
    {
      reason: "同じ名前の作業ツリーがある: 本体-2",
      request: {},
      facts: { worktreeNames: ["本体", "本体-2"] },
    },
  ])("「$reason」と断る", (scene) => {
    expect(creationRefusalOf({ ...request, ...scene.request }, { ...facts, ...scene.facts })).toBe(
      scene.reason,
    )
  })
})
