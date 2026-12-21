import { describe, expect, it } from "vitest"

import type { HubWorktreeInspection } from "../../../../../../src/browser/components/page/hub/domain/hub-operation.ts"
import {
  INITIAL_WORKTREE_REMOVAL,
  reduceWorktreeRemoval,
  removalCheckRows,
  type WorktreeRemoval,
  type WorktreeRemovalInput,
} from "../../../../../../src/browser/components/page/hub/domain/worktree-removal.ts"

const VIEW: HubWorktreeInspection = {
  rooms: [],
  rows: [{ mark: "ok", label: "未コミットの変更", detail: "無い" }],
  submit: "削除",
  discard: false,
  blocked: false,
  seen: { uncommittedDigest: "fake-digest", uncommittedCount: 0, roomChildren: [] },
}

function reduceAll(inputs: readonly WorktreeRemovalInput[]): WorktreeRemoval {
  return inputs.reduce(reduceWorktreeRemoval, INITIAL_WORKTREE_REMOVAL)
}

describe("reduceWorktreeRemoval", () => {
  it("消すのを断られたら検査し直し、理由を検査の結果に持ち越す", () => {
    expect(
      reduceAll([
        { kind: "inspected", view: VIEW },
        { kind: "remove" },
        { kind: "remove-refused", text: "未コミットの変更が増えた" },
        { kind: "inspected", view: VIEW },
      ]),
    ).toEqual({ kind: "inspected", view: VIEW, reason: "未コミットの変更が増えた" })
  })

  it("消さない印のある検査の結果では、押しても消す段へ進まない", () => {
    const blocked = { ...VIEW, blocked: true }

    expect(reduceAll([{ kind: "inspected", view: blocked }, { kind: "remove" }])).toEqual({
      kind: "inspected",
      view: blocked,
    })
  })

  it("検査の口に断られたら読めない段にし、消した知らせは消している段からだけ受ける", () => {
    expect(reduceAll([{ kind: "inspect-refused", text: "作業ツリーでない" }])).toEqual({
      kind: "unreadable",
      reason: "作業ツリーでない",
    })
    expect(
      reduceAll([
        { kind: "inspected", view: VIEW },
        { kind: "removed", notice: "ブランチ x は残した" },
      ]),
    ).toEqual({ kind: "inspected", view: VIEW })
    expect(
      reduceAll([
        { kind: "inspected", view: VIEW },
        { kind: "remove" },
        { kind: "removed", notice: "ブランチ x は残した" },
      ]),
    ).toEqual({ kind: "removed", notice: "ブランチ x は残した" })
  })
})

describe("removalCheckRows", () => {
  const working = new Map([[7402, { status: "working", endedWhileCollapsed: false }]] as const)

  it("検査のあいだは「検査している…」の1行を出す", () => {
    expect(removalCheckRows(INITIAL_WORKTREE_REMOVAL, new Map())).toEqual([
      { mark: "pending", label: "検査している…", detail: "" },
    ])
  })

  it("表の頭に部屋の行を置き、動いている部屋に部屋から届いた語を添える", () => {
    const view = {
      ...VIEW,
      rooms: [
        { name: "room-2", port: 7402 },
        { name: "room-3", port: 7403 },
        { name: "fake-tree" },
      ],
    }

    expect(removalCheckRows({ kind: "inspected", view }, working)).toEqual([
      {
        mark: "warn",
        label: "部屋",
        detail: "room-2が作業中・room-3・fake-treeが起動中 → 先に止める",
      },
      ...VIEW.rows,
    ])
    expect(removalCheckRows({ kind: "inspected", view: VIEW }, working)[0]).toEqual({
      mark: "ok",
      label: "部屋",
      detail: "動いていない",
    })
  })
})
