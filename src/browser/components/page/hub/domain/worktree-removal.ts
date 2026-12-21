// 作業ツリーの削除のダイアログの段（検査・消す・消した）と、検査の表の頭の「部屋」の行。
// 段はダイアログを開いているあいだだけ持ち、閉じたら捨てる。

import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import type { CheckMark, CheckRow, HubWorktreeInspection } from "./hub-operation.ts"
import type { RoomStatusEntry } from "./hub-page.ts"

/**
 * `inspecting` の `reason` は、消すのを断られて検査し直しているあいだ持ち越す理由。
 * `inspected` の `reason` は断られた理由で、検査の赤い帯より先に出す。
 */
export type WorktreeRemoval =
  | { readonly kind: "inspecting"; readonly reason?: string }
  | { readonly kind: "inspected"; readonly view: HubWorktreeInspection; readonly reason?: string }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "removing"; readonly view: HubWorktreeInspection }
  | { readonly kind: "removed"; readonly notice: string }

export type WorktreeRemovalInput =
  | { readonly kind: "inspected"; readonly view: HubWorktreeInspection }
  | { readonly kind: "inspect-refused"; readonly text: string }
  | { readonly kind: "remove" }
  | { readonly kind: "remove-refused"; readonly text: string }
  | { readonly kind: "removed"; readonly notice: string }

export const INITIAL_WORKTREE_REMOVAL: WorktreeRemoval = { kind: "inspecting" }

/** 段に合わない入力（消していないのに届いた答えなど）は捨てる。 */
export function reduceWorktreeRemoval(
  state: WorktreeRemoval,
  input: WorktreeRemovalInput,
): WorktreeRemoval {
  switch (input.kind) {
    case "inspected":
      return state.kind === "inspecting"
        ? {
            kind: "inspected",
            view: input.view,
            ...(state.reason !== undefined && { reason: state.reason }),
          }
        : state
    case "inspect-refused":
      return state.kind === "inspecting" ? { kind: "unreadable", reason: input.text } : state
    case "remove":
      return state.kind === "inspected" && !state.view.blocked
        ? { kind: "removing", view: state.view }
        : state
    case "remove-refused":
      return state.kind === "removing" ? { kind: "inspecting", reason: input.text } : state
    case "removed":
      return state.kind === "removing" ? { kind: "removed", notice: input.notice } : state
  }
}

/** 検査の表の行1つ。`pending` は検査のあいだの、印を描かない行。 */
export type RemovalCheckRow = {
  readonly mark: CheckMark | "pending"
  readonly label: string
  readonly detail: string
}

/** 検査の表の行。検査のあいだは「検査している…」の1行、表を出さない段では空。 */
export function removalCheckRows(
  state: WorktreeRemoval,
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): readonly RemovalCheckRow[] {
  switch (state.kind) {
    case "inspecting":
      return [{ mark: "pending", label: "検査している…", detail: "" }]
    case "inspected":
    case "removing":
      return [removalRoomsRow(state.view.rooms, statuses), ...state.view.rows]
    case "unreadable":
    case "removed":
      return []
  }
}

/** 表の頭の「部屋」の行。動いている部屋に、部屋から届いた語を添える。 */
function removalRoomsRow(
  rooms: HubWorktreeInspection["rooms"],
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): CheckRow {
  if (rooms.length === 0) {
    return { mark: "ok", label: "部屋", detail: "動いていない" }
  }
  const names = rooms.map(({ name, port }) => {
    if (port === undefined) {
      return `${name}が起動中`
    }
    const status = statuses.get(port)?.status ?? "none"
    return status === "none" ? name : `${name}が${ROOM_STATUS_MARKS[status].label}`
  })
  return { mark: "warn", label: "部屋", detail: `${names.join("・")} → 先に止める` }
}
