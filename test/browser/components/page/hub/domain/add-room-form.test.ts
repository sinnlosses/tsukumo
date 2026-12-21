import { describe, expect, it } from "vitest"

import {
  type AddRoomForm,
  type AddRoomFormInput,
  addRoomRequestOf,
  initialAddRoomForm,
  reduceAddRoomForm,
} from "../../../../../../src/browser/components/page/hub/domain/add-room-form.ts"
import type { HubAddRoomChoices } from "../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"

function creation(name: string, hasLockfile: boolean): HubAddRoomChoices["creations"][number] {
  return {
    repository: { name, path: `~/${name}` },
    name: `${name}-4`,
    hint: `今ある ${name}-1〜3 の次`,
    parent: `~/${name}-worktrees`,
    branches: ["main", "origin/main"],
    hasLockfile,
  }
}

const FREE = { path: "/fake/home/alpha-2", name: "alpha-2", detail: "~/alpha-2・ブランチ topic" }

const CHOICES: HubAddRoomChoices = {
  worktrees: [FREE],
  creations: [creation("alpha", true), creation("beta", false)],
}

function reduceAll(
  form: AddRoomForm,
  inputs: readonly AddRoomFormInput[],
  choices: HubAddRoomChoices = CHOICES,
): AddRoomForm {
  return inputs.reduce((current, input) => reduceAddRoomForm(current, input, choices), form)
}

describe("initialAddRoomForm", () => {
  it("部屋の無い作業ツリーがあればそれを、無くて作れるなら新しい作業ツリーを、どちらも無ければほかのディレクトリを選んで開く", () => {
    const start = { kind: "default" } as const

    expect(initialAddRoomForm(CHOICES, start)).toMatchObject({
      place: "worktree",
      worktree: FREE.path,
    })
    expect(initialAddRoomForm({ ...CHOICES, worktrees: [] }, start).place).toBe("new")
    expect(initialAddRoomForm({ worktrees: [], creations: [] }, start)).toMatchObject({
      place: "directory",
      creation: "none",
    })
  })

  it("群の見出しの「＋」からは、そのリポジトリの既定を入れた新しい作業ツリーで開く", () => {
    const form = initialAddRoomForm(CHOICES, { kind: "repository", path: "~/beta" })

    expect(form).toMatchObject({
      place: "new",
      reason: "",
      creation: { repository: "~/beta", name: "beta-4", branch: "beta-4", base: "main" },
    })
  })

  it("見つからないリポジトリから開いたら、作れない理由を出す", () => {
    expect(initialAddRoomForm(CHOICES, { kind: "repository", path: "~/gone" })).toMatchObject({
      place: "new",
      reason: "このリポジトリのブランチを読めず、作業ツリーを作れない",
    })
  })
})

describe("reduceAddRoomForm", () => {
  const opened = initialAddRoomForm(CHOICES, { kind: "repository", path: "~/alpha" })

  it("名前を変えると、ブランチ名を手で変えるまでは名前の trim に合わせる", () => {
    const named = reduceAll(opened, [{ kind: "name", value: " fix-x " }])
    expect(named.creation).toMatchObject({ name: " fix-x ", branch: "fix-x" })

    const pinned = reduceAll(named, [
      { kind: "branch", value: "topic/x" },
      { kind: "name", value: "fix-y" },
    ])
    expect(pinned.creation).toMatchObject({ name: "fix-y", branch: "topic/x" })
  })

  it("リポジトリを選び直すと、名前・ブランチ・元にするブランチ・依存の印・追従を入れ直す", () => {
    const changed = reduceAll(opened, [
      { kind: "branch", value: "topic/x" },
      { kind: "base", value: "origin/main" },
      { kind: "install", value: false },
      { kind: "repository", path: "~/beta" },
      { kind: "name", value: "beta-9" },
    ])

    expect(changed.creation).toEqual({
      repository: "~/beta",
      name: "beta-9",
      base: "main",
      branch: "beta-9",
      branchFollowsName: true,
      install: true,
    })
  })

  it("場所を替えると理由を消す", () => {
    const refused = reduceAll(opened, [{ kind: "reason", reason: "断られた" }])

    expect(reduceAll(refused, [{ kind: "place", place: "directory" }]).reason).toBe("")
  })
})

describe("addRoomRequestOf", () => {
  const opened = initialAddRoomForm(CHOICES, { kind: "repository", path: "~/alpha" })

  it("新しい作業ツリーは作成の口へ送り、依存の印は lockfile のあるリポジトリだけ立てる", () => {
    expect(addRoomRequestOf(opened, CHOICES)).toEqual({
      kind: "request",
      request: {
        route: "create-worktree",
        body: {
          repository: "~/alpha",
          name: "alpha-4",
          branch: "alpha-4",
          base: "main",
          install: true,
        },
      },
    })
    const beta = reduceAll(opened, [{ kind: "repository", path: "~/beta" }])
    expect(addRoomRequestOf(beta, CHOICES)).toMatchObject({
      request: { body: { repository: "~/beta", install: false } },
    })
  })

  it("足りない欄は送らずに理由を返す", () => {
    expect(addRoomRequestOf(reduceAll(opened, [{ kind: "name", value: "  " }]), CHOICES)).toEqual({
      kind: "reason",
      reason: "名前を入れる",
    })
    expect(
      addRoomRequestOf(
        reduceAll(opened, [
          { kind: "branch", value: " " },
          { kind: "name", value: "x" },
        ]),
        CHOICES,
      ),
    ).toEqual({ kind: "reason", reason: "ブランチ名を入れる" })
    const directory = reduceAll(opened, [{ kind: "place", place: "directory" }])
    expect(addRoomRequestOf(directory, CHOICES)).toEqual({ kind: "reason", reason: "パスを入れる" })
  })

  it("部屋の無い作業ツリーとほかのディレクトリは追加の口へ、パスを trim して送る", () => {
    const worktree = initialAddRoomForm(CHOICES, { kind: "default" })
    expect(addRoomRequestOf(worktree, CHOICES)).toEqual({
      kind: "request",
      request: { route: "add-room", body: { place: "worktree", path: FREE.path } },
    })
    const directory = reduceAll(worktree, [
      { kind: "place", place: "directory" },
      { kind: "directory", value: " ~/somewhere " },
    ])
    expect(addRoomRequestOf(directory, CHOICES)).toEqual({
      kind: "request",
      request: { route: "add-room", body: { place: "directory", path: "~/somewhere" } },
    })
  })
})
