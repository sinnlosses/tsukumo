// ハブのページへ渡す表示の形（`HubSnapshot`）を、部屋・行・作業ツリー・追加の選択肢から組む。外の世界に触らない。
// 群・行・番号は `groupRooms`・`groupRows` の並びのまま渡し、字はここで作る（ページは字を作らない）。

import { basename } from "node:path"

import type { HubSnapshot } from "../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import { failedRowNote, worktreeRemovalOf } from "./hub-sidebar.ts"
import { addRoomWorktreeDetail, type HubAddRoom, seriesHint } from "./room-dialog.ts"
import {
  type GroupRow,
  groupRooms,
  groupRows,
  type NumberedRoom,
  type RepositoryWorktrees,
  type RoomGroup,
  roomsInNumberOrder,
} from "./room-group.ts"
import { roomDetail, roomPlace } from "./room-label.ts"
import { FAILED_REASONS, type RoomSlot, type RowOnlySlot, STARTING_STEPS } from "./room-slot.ts"

/** ハブが要求ごとに読む、ページに映すものの全部。文字列のページと snapshot が同じものを読む。 */
export type HubView = {
  readonly slots: readonly RoomSlot[]
  readonly repositories: readonly RepositoryWorktrees[]
  readonly addRoom: HubAddRoom
  /** 削除の項目を出す作業ツリーのパス。 */
  readonly removableWorktrees: readonly string[]
  readonly stopAllRoomPorts: readonly number[]
  readonly revision: number
  readonly canBringToFront: boolean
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
