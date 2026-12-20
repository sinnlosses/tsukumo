// サイドバーの行のメニューに出す、作業ツリーの削除の項目を検証する。

import { describe, expect, it } from "vitest"

import { hubSidebarHtml } from "../../../scripts/hub/hub-sidebar.ts"
import {
  type RoomRepository,
  roomGridPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import { groupRooms, type RepositoryWorktrees } from "../../../scripts/hub/room-group.ts"
import type { RoomOwner, RoomSlot } from "../../../scripts/hub/room-slot.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const HOME = "/架空"
const ALPHA = { name: "架空のリポジトリA", path: "/架空/alpha" } satisfies RoomRepository
const BETA = { name: "架空のリポジトリB", path: "/架空/beta" } satisfies RoomRepository

const STOP_AND_REMOVE = "部屋を止めて作業ツリーを削除…"
const REMOVE = "作業ツリーを削除…"

function room(port: number, cwd: string, owner: RoomOwner): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: `http://127.0.0.1:${String(port)}/`,
      cwd,
      worktree: cwd.split("/").at(-1) ?? "",
      repository: ALPHA,
    },
    owner,
  }
}

function setupFailed(index: number, cwd: string): RoomSlot {
  return {
    kind: "failed",
    reason: "setup",
    index,
    cwd,
    logPath: `/架空/log/${String(index)}.log`,
    worktree: cwd.split("/").at(-1) ?? "",
    repository: ALPHA,
  }
}

const SPAWNED = {
  kind: "spawned",
  child: { index: 1, pid: 101, cwd: "/架空/alpha-2", logPath: "/架空/log/1.log" },
} satisfies RoomOwner

const SLOTS = [
  room(7401, "/架空/alpha-2", SPAWNED),
  setupFailed(2, "/架空/alpha-2"),
  setupFailed(3, "/架空/alpha-4"),
  room(7402, "/架空/alpha-5", { kind: "external" }),
] satisfies readonly RoomSlot[]

function placed(...paths: readonly string[]): RepositoryWorktrees["worktrees"] {
  return paths.map((path) => ({ path, cwds: [path] }))
}

const REPOSITORIES = [
  {
    repository: ALPHA,
    worktrees: placed(
      "/架空/alpha",
      "/架空/alpha-2",
      "/架空/alpha-3",
      "/架空/alpha-4",
      "/架空/alpha-5",
    ),
  },
  { repository: BETA, worktrees: placed("/架空/beta", "/架空/beta-2", "/架空/beta-3") },
] satisfies readonly RepositoryWorktrees[]

const REMOVABLE = ["/架空/alpha-2", "/架空/alpha-3", "/架空/alpha-4", "/架空/beta-3"]

const HTML = hubSidebarHtml(groupRooms(SLOTS, REPOSITORIES), {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [] },
  removableWorktrees: REMOVABLE,
  addRoom: { home: HOME },
})

/** 行ごとの、種類・作業ツリーのパス・「⋯」の有無と、削除の項目の見出し・語・ダイアログに渡す名前と置き場。 */
function sidebarRows(html: string) {
  return html
    .split('<li class="sidebar-row')
    .slice(1)
    .map((li) => {
      const group = li
        .split('<div class="room-menu-group"')
        .find((chunk) => chunk.includes('class="worktree-remove"'))
      return {
        kind: /data-kind="([^"]*)"/.exec(li)?.[1],
        path: /data-worktree-path="([^"]*)"/.exec(li)?.[1],
        more: li.includes('class="row-more"'),
        remove:
          group === undefined
            ? undefined
            : {
                heading: /aria-label="([^"]*)"/.exec(group)?.[1],
                label: /class="worktree-remove"[^>]*>([^<]*)/.exec(group)?.[1],
                name: /data-worktree-name="([^"]*)"/.exec(group)?.[1],
                place: /data-worktree-place="([^"]*)"/.exec(group)?.[1],
              },
      }
    })
}

function removeItem(name: string, label: string) {
  return { heading: `作業ツリー ${name}`, label, name, place: `~/${name}` }
}

describe("作業ツリーの削除の項目", () => {
  it.each([
    {
      row: `ハブが起こした部屋の行は「${STOP_AND_REMOVE}」`,
      expected: {
        kind: "room",
        path: "/架空/alpha-2",
        more: true,
        remove: removeItem("alpha-2", STOP_AND_REMOVE),
      },
    },
    {
      row: `ハブが起こした部屋と同じ作業ツリーの、依存を入れられなかった失敗の行も「${STOP_AND_REMOVE}」`,
      expected: {
        kind: "failed",
        path: "/架空/alpha-2",
        more: true,
        remove: removeItem("alpha-2", STOP_AND_REMOVE),
      },
    },
    {
      row: `部屋の無い行は「⋯」と「${REMOVE}」`,
      expected: {
        kind: "roomless",
        path: "/架空/alpha-3",
        more: true,
        remove: removeItem("alpha-3", REMOVE),
      },
    },
    {
      row: `依存を入れられなかった失敗の行は「${REMOVE}」`,
      expected: {
        kind: "failed",
        path: "/架空/alpha-4",
        more: true,
        remove: removeItem("alpha-4", REMOVE),
      },
    },
    {
      row: "消せない作業ツリーの外の部屋の行は削除の項目を持たない",
      expected: { kind: "room", path: "/架空/alpha-5", more: true, remove: undefined },
    },
    {
      row: "消せない本体のチェックアウトの行は「⋯」も削除の項目も持たない",
      expected: { kind: "roomless", path: "/架空/alpha", more: false, remove: undefined },
    },
    {
      row: "消せない部屋の無い行は「⋯」も削除の項目も持たない",
      expected: { kind: "roomless", path: "/架空/beta-2", more: false, remove: undefined },
    },
  ])("$row", ({ expected }) => {
    expect(sidebarRows(HTML)).toContainEqual(expected)
  })

  it("メニューの id がページの中で重ならない", () => {
    const ids = [...HTML.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])

    expect(ids).toContain("worktree-menu-1-2")
    expect(new Set(ids).size).toBe(ids.length)
  })
})
