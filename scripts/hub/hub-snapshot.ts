// ハブのページへ渡す表示の形（`HubSnapshot`）を、部屋・行・作業ツリー・追加の選択肢から組む。外の世界に触らない。
// 群・行・番号は `groupRooms`・`groupRows` の並びのまま渡し、字はここで作る（ページは字を作らない）。

import { basename } from "node:path"

import type { HubSnapshot } from "../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import {
  type GroupRow,
  groupRooms,
  groupRows,
  type GroupWorktree,
  type NumberedRoom,
  type RepositoryWorktrees,
  type RoomGroup,
  roomsInNumberOrder,
} from "./room-group.ts"
import { roomDetail, roomPlace } from "./room-label.ts"
import { FAILED_REASONS, type RoomSlot, type RowOnlySlot, STARTING_STEPS } from "./room-slot.ts"
import type { WorktreeCreationChoice, WorktreeSeries } from "./worktree-create.ts"
import type { RepositoryWorktree } from "./worktree-list.ts"

/**
 * 追加のダイアログの選択肢。`worktrees` はページを組んだときの部屋の無い作業ツリー、`creations` は作業ツリーを作れるリポジトリの既定で、
 * `home` は字のパスを `~` にするのに使う。
 */
type HubAddRoom = {
  readonly worktrees: readonly RepositoryWorktree[]
  readonly creations: readonly WorktreeCreationChoice[]
  readonly home: string
}

/** ハブが要求ごとに読む、ページに映すものの全部。 */
export type HubView = {
  readonly slots: readonly RoomSlot[]
  readonly repositories: readonly RepositoryWorktrees[]
  readonly addRoom: HubAddRoom
  /** 削除の項目を出す作業ツリーのパス。 */
  readonly removableWorktrees: readonly string[]
  readonly stopAllRoomPorts: readonly number[]
  readonly revision: number
  readonly canBringToFront: boolean
  readonly listWidth: number
}

type HubGroup = HubSnapshot["groups"][number]

type HubRow = HubGroup["rows"][number]

type HubWorktreeRef = Extract<HubRow, { readonly kind: "roomless" }>["worktree"]

export function buildHubSnapshot(view: HubView): HubSnapshot {
  const { home } = view.addRoom
  const groups = groupRooms(view.slots, view.repositories)
  const removals = new Map(
    groups
      .flatMap((group) => group.worktrees)
      .filter(({ path }) => view.removableWorktrees.includes(path))
      .map((worktree) => [worktree.path, worktreeRemovalOf(worktree)] as const),
  )
  const refOf = (path: string): HubWorktreeRef => ({
    path,
    name: basename(path),
    place: homeShortenedPath(path, home),
    removal: removals.get(path) ?? "none",
  })
  return {
    revision: view.revision,
    canBringToFront: view.canBringToFront,
    listWidth: view.listWidth,
    stopAllRoomPorts: [...view.stopAllRoomPorts],
    rooms: roomsInNumberOrder(groups).map(hubRoomOf),
    groups: groups.map((group) => hubGroupOf(group, refOf)),
    addRoom: {
      worktrees: view.addRoom.worktrees.map((worktree) => ({
        path: worktree.path,
        name: basename(worktree.path),
        detail: addRoomWorktreeDetail(worktree, home),
      })),
      creations: view.addRoom.creations.map((creation) => ({
        repository: creation.repository,
        name: creation.name,
        hint: seriesHint(creation.series),
        parent: homeShortenedPath(creation.parent, home),
        branches: [...creation.branches],
        hasLockfile: creation.hasLockfile,
      })),
    },
  }
}

/** 消せる作業ツリーの削除が、ハブが起こした部屋か起動中の行を止めるか。同じ作業ツリーの行はどれも同じ語になる。 */
function worktreeRemovalOf({ rooms, rowOnly }: GroupWorktree): "remove" | "stop-and-remove" {
  return rooms.some(({ owner }) => owner.kind === "spawned") ||
    rowOnly.some(({ kind }) => kind === "starting")
    ? "stop-and-remove"
    : "remove"
}

/** 失敗の行の説明。準備の失敗は個別の理由を添える。 */
function failedRowNote(slot: Extract<RowOnlySlot, { readonly kind: "failed" }>): string {
  const { detail } = FAILED_REASONS[slot.reason]
  return slot.message === undefined ? detail : `${detail}（${slot.message}）`
}

/** 追加のダイアログの、部屋の無い作業ツリーの選択肢に添える字（ホームを `~` にしたパスとブランチ）。 */
function addRoomWorktreeDetail(worktree: RepositoryWorktree, home: string): string {
  return [
    homeShortenedPath(worktree.path, home),
    ...(worktree.branch === undefined ? [] : [`ブランチ ${worktree.branch}`]),
  ].join("・")
}

/** 既定の名前を決めた並びの添え字。並びが無ければ空。 */
function seriesHint(series?: WorktreeSeries): string {
  if (series === undefined) {
    return ""
  }
  const range =
    series.min === series.max ? String(series.min) : `${String(series.min)}〜${String(series.max)}`
  return `今ある ${series.base}-${range} の次`
}

function hubRoomOf({ number, room, owner }: NumberedRoom): HubSnapshot["rooms"][number] {
  return {
    number,
    port: room.port,
    name: room.name,
    url: room.url,
    place: roomPlace(room),
    detail: roomDetail(room),
    owner:
      owner.kind === "spawned"
        ? { kind: "spawned", child: owner.child.index, worktree: room.worktree ?? room.cwd }
        : { kind: "external" },
  }
}

function hubGroupOf(group: RoomGroup, refOf: (path: string) => HubWorktreeRef): HubGroup {
  return {
    heading:
      group.kind === "repository"
        ? { kind: "repository", name: group.repository.name, path: group.repository.path }
        : { kind: "other" },
    roomCount: group.rooms.length,
    rows: groupRows(group).map((row) => hubRowOf(row, refOf)),
  }
}

function hubRowOf(row: GroupRow, refOf: (path: string) => HubWorktreeRef): HubRow {
  const at = (path?: string) => (path === undefined ? {} : { worktree: refOf(path) })
  switch (row.kind) {
    case "room":
      return { kind: "room", port: row.numbered.room.port, ...at(row.worktreePath) }
    case "row-only":
      return { ...rowOnlyOf(row.slot), ...at(row.worktreePath) }
    case "roomless": {
      const worktree = refOf(row.worktree.path)
      const { branch } = row.worktree
      return {
        kind: "roomless",
        worktree,
        ...(branch === undefined || branch === worktree.name ? {} : { branch }),
      }
    }
    case "lane":
      return {
        kind: "lane",
        task: row.lane.task,
        name: basename(row.worktree.path),
        path: row.worktree.path,
        leftover: row.lane.state === "LEFTOVER",
      }
  }
}

function rowOnlyOf(slot: RowOnlySlot): Extract<HubRow, { readonly kind: "starting" | "failed" }> {
  const place = { child: slot.index, name: slot.worktree, cwd: slot.cwd }
  return slot.kind === "starting"
    ? { kind: "starting", ...place, note: STARTING_STEPS[slot.step] }
    : {
        kind: "failed",
        ...place,
        label: FAILED_REASONS[slot.reason].status,
        note: failedRowNote(slot),
        restartable: FAILED_REASONS[slot.reason].restartable,
      }
}
