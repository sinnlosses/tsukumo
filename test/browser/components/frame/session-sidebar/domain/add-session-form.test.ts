import { describe, expect, it } from "vitest"

import {
  type AddSessionForm,
  type AddSessionFormInput,
  addSessionRequestOf,
  creationPlaceOf,
  initialAddSessionForm,
  reduceAddSessionForm,
  seriesHintOf,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/add-session-form.ts"
import type { CreationChoice } from "../../../../../../src/shared/worktree/worktree-creation.ts"

const HOME = "/架空の家"

function choice(name: string, hasLockfile: boolean): CreationChoice {
  return {
    repository: { name, path: `${HOME}/${name}` },
    name: `${name}-4`,
    parent: `${HOME}/${name}-worktrees`,
    branches: ["main", "release"],
    hasLockfile,
  }
}

const ALPHA = choice("alpha", true)
const CHOICES = [ALPHA, choice("beta", false)]
const VACANT = `${HOME}/alpha-2`
const ALPHA_START = { kind: "repository", path: `${HOME}/alpha` } as const

function reduceAll(
  form: AddSessionForm,
  inputs: readonly AddSessionFormInput[],
  choices: readonly CreationChoice[] = CHOICES,
): AddSessionForm {
  return inputs.reduce((current, input) => reduceAddSessionForm(current, input, choices), form)
}

describe("initialAddSessionForm", () => {
  it("セッションの無い作業ツリーがあればそれを、無ければ新しい作業ツリーを選んで開く", () => {
    expect(initialAddSessionForm(CHOICES, [VACANT], { kind: "default" })).toMatchObject({
      place: "vacant",
      vacant: VACANT,
    })
    expect(initialAddSessionForm([], [], { kind: "default" })).toMatchObject({
      place: "new",
      draft: "none",
    })
  })

  it("群の見出しの「＋」からは、そのリポジトリの既定を入れた新しい作業ツリーで開く", () => {
    const start = { kind: "repository", path: `${HOME}/beta` } as const

    expect(initialAddSessionForm(CHOICES, [VACANT], start)).toMatchObject({
      place: "new",
      reason: "",
      draft: { repository: `${HOME}/beta`, name: "beta-4", branch: "beta-4", base: "main" },
    })
  })

  it("選択肢に無いリポジトリから開いたら、作れない理由を出す", () => {
    const start = { kind: "repository", path: "/架空/消えた" } as const

    expect(initialAddSessionForm(CHOICES, [VACANT], start)).toMatchObject({
      place: "new",
      reason: "このリポジトリのブランチを読めず、作業ツリーを作れない",
    })
  })
})

describe("reduceAddSessionForm", () => {
  const opened = initialAddSessionForm(CHOICES, [], ALPHA_START)

  it("名前を変えると、ブランチ名を手で変えるまでは前後の空白を除いた名前に合わせる", () => {
    const named = reduceAll(opened, [{ kind: "name", value: " fix-x " }])
    expect(named.draft).toMatchObject({ name: " fix-x ", branch: "fix-x" })

    const pinned = reduceAll(named, [
      { kind: "branch", value: "topic/x" },
      { kind: "name", value: "fix-y" },
    ])
    expect(pinned.draft).toMatchObject({ name: "fix-y", branch: "topic/x" })
  })

  it("リポジトリを選び直すと、欄をそのリポジトリの既定に入れ直す", () => {
    const changed = reduceAll(opened, [
      { kind: "branch", value: "topic/x" },
      { kind: "base", value: "release" },
      { kind: "install", value: false },
      { kind: "repository", path: `${HOME}/beta` },
    ])

    expect(changed.draft).toEqual({
      repository: `${HOME}/beta`,
      name: "beta-4",
      base: "main",
      branch: "beta-4",
      branchFollowsName: true,
      install: true,
    })
  })

  it("場所を替えると理由を消す", () => {
    const refused = reduceAll(opened, [{ kind: "reason", reason: "架空の断り" }])

    expect(reduceAll(refused, [{ kind: "place", place: "vacant" }]).reason).toBe("")
  })
})

describe("addSessionRequestOf", () => {
  const opened = initialAddSessionForm(CHOICES, [], ALPHA_START)

  it("新しい作業ツリーは作る頼みにし、依存の印は lockfile のあるリポジトリだけ立てる", () => {
    expect(addSessionRequestOf(opened, CHOICES)).toEqual({
      kind: "create",
      request: {
        repository: `${HOME}/alpha`,
        name: "alpha-4",
        branch: "alpha-4",
        base: "main",
        install: true,
        startSession: true,
      },
    })
    const beta = reduceAll(opened, [{ kind: "repository", path: `${HOME}/beta` }])
    expect(addSessionRequestOf(beta, CHOICES)).toMatchObject({ request: { install: false } })
  })

  it("セッションの無い作業ツリーは、そのパスで始める", () => {
    const vacant = initialAddSessionForm(CHOICES, [VACANT], { kind: "default" })

    expect(addSessionRequestOf(vacant, CHOICES)).toEqual({ kind: "start", path: VACANT })
  })

  it.each([
    {
      name: "名前が空白だけ",
      inputs: [{ kind: "name", value: " " }] as const,
      reason: "名前を入れる",
    },
    {
      name: "ブランチ名が空白だけ",
      inputs: [{ kind: "branch", value: " " }] as const,
      reason: "ブランチ名を入れる",
    },
    {
      name: "始める作業ツリーが無い",
      inputs: [{ kind: "place", place: "vacant" }] as const,
      reason: "セッションを始める作業ツリーが無い",
    },
  ])("$name なら、送らずに理由を返す", ({ inputs, reason }) => {
    expect(addSessionRequestOf(reduceAll(opened, inputs), CHOICES)).toEqual({
      kind: "incomplete",
      reason,
    })
  })
})

describe("欄に添える字", () => {
  it("作る場所は、置き場の親に、前後の空白を除いた名前をつなぐ", () => {
    const { draft } = reduceAll(initialAddSessionForm(CHOICES, [], ALPHA_START), [
      { kind: "name", value: " fix-x " },
    ])

    expect(draft).not.toBe("none")
    if (draft !== "none") {
      expect(creationPlaceOf(draft, ALPHA)).toBe(`${HOME}/alpha-worktrees/fix-x`)
    }
  })

  it.each([
    { series: undefined, hint: "" },
    { series: { base: "alpha", min: 2, max: 2 }, hint: "今ある alpha-2 の次" },
    { series: { base: "alpha", min: 1, max: 3 }, hint: "今ある alpha-1〜3 の次" },
  ])("名前の添え字は「$hint」", ({ series, hint }) => {
    expect(seriesHintOf(series)).toBe(hint)
  })
})
