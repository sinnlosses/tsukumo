// サイドバーの行の操作と ⋯ のメニューの項目、操作をページの入力・確認・送りのどれにするかの判定。
// 項目と語は行の種類と部屋の持ち主で決まる。行の部品は操作を選んで渡すだけで、送り先・確認の要否・語を知らない。

import { entries } from "remeda"

import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"
import { type HubDialog, ROOM_CONFIRM_ALERTS, type RoomConfirmDialog } from "./hub-dialog.ts"
import type { HubOperationRequest } from "./hub-operation.ts"
import type { HubPageInput, RoomStatusEntry } from "./hub-page.ts"
import type { HubRoom, HubRow, HubRowKey, HubWorktreeRef } from "./hub-snapshot.ts"

type ChildOperation = "restart" | "stop" | "dismiss" | "log"

/** 確認の題と導入文の字。動いているハブの部屋だけが持つ。 */
type ChildRoom = {
  readonly port: number
  readonly name: string
  readonly worktree: string
}

export type HubRowAction =
  | { readonly kind: "open"; readonly port: number }
  | { readonly kind: "bring-to-front"; readonly port: number }
  | {
      readonly kind: "child"
      readonly operation: ChildOperation
      readonly child: number
      readonly room: ChildRoom | "none"
    }
  | { readonly kind: "start-worktree"; readonly path: string }
  | { readonly kind: "remove-worktree"; readonly worktree: HubWorktreeRef }

export type HubMenuItem = {
  readonly label: string
  /** 部屋を止める項目だけ `danger`。 */
  readonly tone: "default" | "danger"
  /** `Kbd` の `keys` の書き方。 */
  readonly shortcut?: string
  readonly action: HubRowAction
}

export type HubMenuSection = {
  readonly title: string
  readonly items: readonly HubMenuItem[]
}

/** 送る操作の行き先と、送っているあいだ行に出す語と、受けられたら並びを読み直すか。 */
export type HubRowSend = {
  readonly request: HubOperationRequest
  readonly sending: string
  readonly reloads: boolean
}

export type HubRowStep =
  | { readonly kind: "page"; readonly input: HubPageInput }
  | ({ readonly kind: "send" } & HubRowSend)
  | { readonly kind: "bring-to-front"; readonly port: number }

const CHILD_OPERATIONS = {
  restart: { route: "restart-room", sending: "起こし直している…", reloads: true },
  stop: { route: "stop-room", sending: "止めている…", reloads: true },
  dismiss: { route: "stop-room", sending: "行を消している…", reloads: true },
  log: { route: "open-room-log", sending: "ログを開いている…", reloads: false },
} as const satisfies Record<
  ChildOperation,
  {
    readonly route: "stop-room" | "restart-room" | "open-room-log"
    readonly sending: string
    readonly reloads: boolean
  }
>

const REMOVAL_LABELS = {
  remove: "作業ツリーを削除…",
  "stop-and-remove": "部屋を止めて作業ツリーを削除…",
} as const satisfies Record<Exclude<HubWorktreeRef["removal"], "none">, string>

const ALERTS: ReadonlyMap<RoomStatus, string> = new Map(entries(ROOM_CONFIRM_ALERTS))

/**
 * 行の ⋯ のメニュー。組は「部屋 <名前>」と「作業ツリー <名前>」で、項目の無い組は返さない。
 * 空の配列なら行は ⋯ を出さない。止める・起こし直す・ログを開くの宛先は子の番号なので、ハブが起こした部屋だけに出す。
 * ハブの子は自分のタブを持たないので、「元のタブへ」は外の部屋だけ。
 */
export function rowMenuOf(
  row: HubRow,
  room: HubRoom | undefined,
  canBringToFront: boolean,
): readonly HubMenuSection[] {
  const removal = removalItems(row.kind === "lane" ? undefined : row.worktree)
  switch (row.kind) {
    case "room":
      return room === undefined
        ? []
        : sections([
            { title: `部屋 ${room.name}`, items: roomItems(room, canBringToFront) },
            { title: `作業ツリー ${row.worktree?.name ?? ""}`.trimEnd(), items: removal },
          ])
    case "starting":
      return sections([
        {
          title: `作業ツリー ${row.name}`,
          items: [childItem(row.child, "log"), childItem(row.child, "stop"), ...removal],
        },
      ])
    case "failed":
      return sections([
        {
          title: `作業ツリー ${row.name}`,
          items: [
            ...(row.restartable ? [childItem(row.child, "restart")] : []),
            childItem(row.child, "log"),
            childItem(row.child, "dismiss"),
            ...removal,
          ],
        },
      ])
    case "roomless":
      return sections([{ title: `作業ツリー ${row.worktree.name}`, items: removal }])
    case "lane":
      return []
  }
}

/**
 * 行の操作を、ページの入力（開く・ダイアログを開く）・元のタブへ・送るのどれにするか。
 * 動いているハブの部屋を止める・起こし直すときは、部屋から届いた生の語に注意の帯があれば確認を開き、帯を写す。
 */
export function rowActionStep(
  rowKey: HubRowKey,
  action: HubRowAction,
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): HubRowStep {
  switch (action.kind) {
    case "open":
      return { kind: "page", input: { kind: "row", port: action.port } }
    case "bring-to-front":
      return { kind: "bring-to-front", port: action.port }
    case "start-worktree":
      return {
        kind: "send",
        request: { route: "add-room", body: { place: "worktree", path: action.path } },
        sending: "起こしている…",
        reloads: true,
      }
    case "remove-worktree":
      return openDialog({ kind: "worktree-remove", worktree: action.worktree })
    case "child": {
      const confirm = roomConfirmOf(action, statuses)
      return confirm === "none"
        ? { kind: "send", ...childSend(action.operation, action.child) }
        : openDialog({ kind: "room-confirm", rowKey, ...confirm })
    }
  }
}

export function childSend(operation: ChildOperation, child: number): HubRowSend {
  const { route, sending, reloads } = CHILD_OPERATIONS[operation]
  return { request: { route, child }, sending, reloads }
}

function roomConfirmOf(
  action: Extract<HubRowAction, { readonly kind: "child" }>,
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): Omit<RoomConfirmDialog, "kind" | "rowKey"> | "none" {
  const { operation, room } = action
  if (room === "none" || (operation !== "restart" && operation !== "stop")) {
    return "none"
  }
  const alert = ALERTS.get(statuses.get(room.port)?.status ?? "none")
  return alert === undefined
    ? "none"
    : { operation, child: action.child, room: room.name, worktree: room.worktree, alert }
}

function openDialog(dialog: HubDialog): HubRowStep {
  return { kind: "page", input: { kind: "dialog", dialog } }
}

function sections(all: readonly HubMenuSection[]): readonly HubMenuSection[] {
  return all.filter(({ items }) => items.length > 0)
}

function roomItems(room: HubRoom, canBringToFront: boolean): readonly HubMenuItem[] {
  const open: HubMenuItem = {
    label: "開く",
    tone: "default",
    ...(room.number <= 9 && { shortcut: `ctrl+alt+${String(room.number)}` }),
    action: { kind: "open", port: room.port },
  }
  const { owner } = room
  switch (owner.kind) {
    case "external": {
      const bring: HubMenuItem = {
        label: "元のタブへ",
        tone: "default",
        action: { kind: "bring-to-front", port: room.port },
      }
      return [open, ...(canBringToFront ? [bring] : [])]
    }
    case "spawned": {
      const childRoom = { port: room.port, name: room.name, worktree: owner.worktree }
      return [
        open,
        childItem(owner.child, "restart", childRoom),
        childItem(owner.child, "log", childRoom),
        { ...childItem(owner.child, "stop", childRoom), label: "部屋を止める…" },
      ]
    }
  }
}

const CHILD_LABELS = {
  restart: "起こし直す",
  stop: "止める",
  dismiss: "行を消す",
  log: "ログを開く",
} as const satisfies Record<ChildOperation, string>

function childItem(
  child: number,
  operation: ChildOperation,
  room: ChildRoom | "none" = "none",
): HubMenuItem {
  return {
    label: CHILD_LABELS[operation],
    tone: operation === "stop" ? "danger" : "default",
    action: { kind: "child", operation, child, room },
  }
}

function removalItems(worktree?: HubWorktreeRef): readonly HubMenuItem[] {
  if (worktree === undefined || worktree.removal === "none") {
    return []
  }
  return [
    {
      label: REMOVAL_LABELS[worktree.removal],
      tone: "default",
      action: { kind: "remove-worktree", worktree },
    },
  ]
}
