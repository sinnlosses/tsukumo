import { describe, expect, it } from "vitest"

import {
  type AddWorktreeForm,
  type AddWorktreeFormInput,
  addWorktreeRequestOf,
  creationPlaceOf,
  initialAddWorktreeForm,
  reduceAddWorktreeForm,
  seriesHintOf,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/add-worktree-form.ts"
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
const OPENED = initialAddWorktreeForm(CHOICES, `${HOME}/alpha`)

function reduceAll(
  form: AddWorktreeForm,
  inputs: readonly AddWorktreeFormInput[],
): AddWorktreeForm {
  return inputs.reduce(reduceAddWorktreeForm, form)
}

describe("initialAddWorktreeForm", () => {
  it("対象のリポジトリの既定を入れ、セッションを始める印を立てて開く", () => {
    expect(initialAddWorktreeForm(CHOICES, `${HOME}/beta`).draft).toEqual({
      repository: `${HOME}/beta`,
      name: "beta-4",
      base: "main",
      branch: "beta-4",
      branchFollowsName: true,
      install: true,
      startSession: true,
    })
  })

  it("選択肢に無いリポジトリでは欄を持たず、送らずに理由を返す", () => {
    const gone = initialAddWorktreeForm(CHOICES, "/架空/消えた")

    expect(gone.draft).toBe("none")
    expect(addWorktreeRequestOf(gone, CHOICES)).toEqual({
      kind: "incomplete",
      reason: "このリポジトリには作業ツリーを作れない",
    })
  })
})

describe("reduceAddWorktreeForm", () => {
  it("名前を変えると、ブランチ名を手で変えるまでは前後の空白を除いた名前に合わせる", () => {
    const named = reduceAll(OPENED, [{ kind: "name", value: " fix-x " }])
    expect(named.draft).toMatchObject({ name: " fix-x ", branch: "fix-x" })

    const pinned = reduceAll(named, [
      { kind: "branch", value: "topic/x" },
      { kind: "name", value: "fix-y" },
    ])
    expect(pinned.draft).toMatchObject({ name: "fix-y", branch: "topic/x" })
  })
})

describe("addWorktreeRequestOf", () => {
  it("作る頼みにし、依存の印は lockfile のあるリポジトリだけ立てる", () => {
    expect(addWorktreeRequestOf(OPENED, CHOICES)).toEqual({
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
    const beta = initialAddWorktreeForm(CHOICES, `${HOME}/beta`)
    expect(addWorktreeRequestOf(beta, CHOICES)).toMatchObject({ request: { install: false } })
  })

  it("セッションを始める印を外すと、作るだけの頼みになる", () => {
    const only = reduceAll(OPENED, [{ kind: "startSession", value: false }])

    expect(addWorktreeRequestOf(only, CHOICES)).toMatchObject({
      request: { startSession: false },
    })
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
  ])("$name なら、送らずに理由を返す", ({ inputs, reason }) => {
    expect(addWorktreeRequestOf(reduceAll(OPENED, inputs), CHOICES)).toEqual({
      kind: "incomplete",
      reason,
    })
  })
})

describe("欄に添える字", () => {
  it("作る場所は、置き場の親に、前後の空白を除いた名前をつなぐ", () => {
    const { draft } = reduceAll(OPENED, [{ kind: "name", value: " fix-x " }])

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
