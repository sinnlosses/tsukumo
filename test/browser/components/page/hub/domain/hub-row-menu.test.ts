import { describe, expect, it } from "vitest"

import type { RoomStatusEntry } from "../../../../../../src/browser/components/page/hub/domain/hub-page.ts"
import {
  rowActionStep,
  rowMenuOf,
  type HubMenuSection,
} from "../../../../../../src/browser/components/page/hub/domain/hub-row-menu.ts"
import type {
  HubRoom,
  HubRow,
  HubWorktreeRef,
} from "../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import type { RoomStatus } from "../../../../../../src/shared/session/conversation-moment.ts"

function worktree(removal: HubWorktreeRef["removal"]): HubWorktreeRef {
  return { path: "/fake/home/fake-tree", name: "fake-tree", place: "~/fake-tree", removal }
}

function room(number: number, owner: HubRoom["owner"]): HubRoom {
  return {
    number,
    port: 7400 + number,
    name: `room-${String(number)}`,
    url: `http://127.0.0.1:${String(7400 + number)}/?t=fake-token`,
    place: "",
    detail: "",
    owner,
  }
}

const SPAWNED = room(2, { kind: "spawned", child: 5, worktree: "fake-tree" })

/** 組ごとに見出しと項目の字を並べる。キーの添え字は ` [キー]`、危険の色の項目は先頭に `!` を付ける。 */
function labelsOf(sections: readonly HubMenuSection[]): readonly (readonly string[])[] {
  return sections.map((section) => [
    section.title,
    ...section.items.map(
      (item) =>
        `${item.tone === "danger" ? "!" : ""}${item.label}${item.shortcut === undefined ? "" : ` [${item.shortcut}]`}`,
    ),
  ])
}

function statuses(port: number, status: RoomStatus): ReadonlyMap<number, RoomStatusEntry> {
  return new Map([[port, { status, endedWhileCollapsed: false }]])
}

describe("rowMenuOf", () => {
  it("ハブが起こした部屋は、開く・起こし直す・ログ・止めると、作業ツリーの削除を組で出す", () => {
    const row: HubRow = { kind: "room", port: SPAWNED.port, worktree: worktree("stop-and-remove") }

    expect(labelsOf(rowMenuOf(row, SPAWNED, true))).toEqual([
      ["部屋 room-2", "開く [ctrl+alt+2]", "起こし直す", "ログを開く", "!部屋を止める…"],
      ["作業ツリー fake-tree", "部屋を止めて作業ツリーを削除…"],
    ])
  })

  it("外の部屋は開くと、元のタブへ（出せるときだけ）を出し、10番目からはキーを添えない", () => {
    const external = room(10, { kind: "external" })
    const row: HubRow = { kind: "room", port: external.port }

    expect(labelsOf(rowMenuOf(row, external, true))).toEqual([
      ["部屋 room-10", "開く", "元のタブへ"],
    ])
    expect(labelsOf(rowMenuOf(row, external, false))).toEqual([["部屋 room-10", "開く"]])
  })

  it("起動中の行はログ・止める・削除、失敗の行は起こし直せるときだけ起こし直すを出す", () => {
    const place = { child: 7, name: "fake-tree", cwd: "/fake/home/fake-tree", note: "" }
    const starting: HubRow = { kind: "starting", ...place, worktree: worktree("stop-and-remove") }
    const failed = (restartable: boolean): HubRow => ({
      kind: "failed",
      ...place,
      label: "起動に失敗",
      restartable,
      worktree: worktree("remove"),
    })

    expect(labelsOf(rowMenuOf(starting, undefined, true))).toEqual([
      ["作業ツリー fake-tree", "ログを開く", "!止める", "部屋を止めて作業ツリーを削除…"],
    ])
    expect(labelsOf(rowMenuOf(failed(true), undefined, true))).toEqual([
      ["作業ツリー fake-tree", "起こし直す", "ログを開く", "行を消す", "作業ツリーを削除…"],
    ])
    expect(labelsOf(rowMenuOf(failed(false), undefined, true))).toEqual([
      ["作業ツリー fake-tree", "ログを開く", "行を消す", "作業ツリーを削除…"],
    ])
  })

  it("消せない作業ツリーの組は出さず、部屋の無い作業ツリーとレーンは ⋯ を持たない", () => {
    const row: HubRow = { kind: "room", port: SPAWNED.port, worktree: worktree("none") }

    expect(labelsOf(rowMenuOf(row, SPAWNED, false)).map(([title]) => title)).toEqual([
      "部屋 room-2",
    ])
    expect(rowMenuOf({ kind: "roomless", worktree: worktree("none") }, undefined, true)).toEqual([])
    expect(
      labelsOf(rowMenuOf({ kind: "roomless", worktree: worktree("remove") }, undefined, true)),
    ).toEqual([["作業ツリー fake-tree", "作業ツリーを削除…"]])
    expect(
      rowMenuOf(
        { kind: "lane", task: "X-1", name: "lane", path: "/fake/lane", leftover: false },
        undefined,
        true,
      ),
    ).toEqual([])
  })
})

describe("rowActionStep", () => {
  const stop = {
    kind: "child",
    operation: "stop",
    child: 5,
    room: { port: SPAWNED.port, name: "room-2", worktree: "fake-tree" },
  } as const

  it("作業中・答え待ちの部屋を止めるときは、注意の帯を写した確認を開く", () => {
    expect(rowActionStep("room-7402", stop, statuses(SPAWNED.port, "working"))).toEqual({
      kind: "page",
      input: {
        kind: "dialog",
        dialog: {
          kind: "room-confirm",
          rowKey: "room-7402",
          operation: "stop",
          child: 5,
          room: "room-2",
          worktree: "fake-tree",
          alert: "作業の途中。止めると、いまの作業がそこで止まる。",
        },
      },
    })
    expect(
      rowActionStep(
        "room-7402",
        { ...stop, operation: "restart" },
        statuses(SPAWNED.port, "awaiting-answer"),
      ),
    ).toMatchObject({
      input: { dialog: { alert: "答え待ちの質問がある。止めると、答えるまで先へ進まない。" } },
    })
  })

  it("止めても失うものが無い部屋と、部屋の無い子の行はすぐ送る", () => {
    expect(rowActionStep("room-7402", stop, statuses(SPAWNED.port, "done"))).toEqual({
      kind: "send",
      request: { route: "stop-room", child: 5 },
      sending: "止めている…",
      reloads: true,
    })
    expect(
      rowActionStep(
        "child-7",
        { kind: "child", operation: "log", child: 7, room: "none" },
        new Map(),
      ),
    ).toEqual({
      kind: "send",
      request: { route: "open-room-log", child: 7 },
      sending: "ログを開いている…",
      reloads: false,
    })
  })

  it("「起こす」は作業ツリーのパスを追加の口へ、削除は削除のダイアログを開く", () => {
    expect(
      rowActionStep("roomless-x", { kind: "start-worktree", path: "/fake/home/x" }, new Map()),
    ).toEqual({
      kind: "send",
      request: { route: "add-room", body: { place: "worktree", path: "/fake/home/x" } },
      sending: "起こしている…",
      reloads: true,
    })
    expect(
      rowActionStep(
        "roomless-x",
        { kind: "remove-worktree", worktree: worktree("remove") },
        new Map(),
      ),
    ).toEqual({
      kind: "page",
      input: { kind: "dialog", dialog: { kind: "worktree-remove", worktree: worktree("remove") } },
    })
  })
})
