// サイドバーの部屋の行に出す値。部屋が渡した字を選んで並べるだけで、字は作らない。

import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import type { GridRoomDigest, GridRoomSegment } from "../../../../lib/grid-key.ts"
import { type RoomStatusEntry, shownRoomStatus } from "./hub-page.ts"
import type { HubRoom } from "./hub-snapshot.ts"
import type { HubView } from "./hub-view.ts"

type RoomRowView = {
  /** `hidden` は状態の語を出さず、顔の枠を行の地に戻す。 */
  readonly status: ReturnType<typeof shownRoomStatus>
  /** 一覧か全面でこの部屋を開いている。 */
  readonly opened: boolean
  /** 様子の未着・顔の無いパックは `url` を持たない。`alt` は話し手。 */
  readonly face: { readonly url?: string; readonly alt?: string }
  /** 格子のあいだ・選んだ行・セリフの未着では持たない。 */
  readonly speech?: string
  readonly progress:
    | { readonly kind: "none" }
    | {
        readonly kind: "shown"
        readonly segments: readonly GridRoomSegment[]
        readonly position: string
        readonly phase: string
        readonly time: string
      }
  /** 行ごとに改行で区切る。 */
  readonly tooltip: string
}

const EXTERNAL_ROOM_NOTE = "ハブが起こしていない部屋。止める操作は出さない"

const KEY_RELAY_NOTE =
  "番号の枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない"

export function roomRowViewOf(input: {
  readonly room: HubRoom
  readonly view: HubView | "no-room"
  readonly entry?: RoomStatusEntry
  readonly digest?: GridRoomDigest
  readonly worktreeState: string
}): RoomRowView {
  const { room, view, digest } = input
  const status = shownRoomStatus(input.entry)
  const selected = view !== "no-room" && view.room === room.port
  return {
    status,
    opened: selected && view.view !== "grid",
    face: digest === undefined ? {} : { url: digest.faceUrl, alt: digest.speaker },
    speech:
      view !== "no-room" && view.view === "list" && !selected ? digest?.latestSpeech : undefined,
    progress: progressOf(digest, status),
    tooltip: tooltipOf(room, digest, input.worktreeState),
  }
}

function progressOf(
  digest: GridRoomDigest | undefined,
  status: RoomRowView["status"],
): RoomRowView["progress"] {
  const progress = digest?.progress
  if (progress === undefined || progress.kind === "none") {
    return { kind: "none" }
  }
  return {
    kind: "shown",
    segments: progress.segments,
    position: progress.position ?? (status === "hidden" ? "" : ROOM_STATUS_MARKS[status].mark),
    phase: progress.headLabel,
    time: progress.estimate ?? progress.elapsed,
  }
}

function tooltipOf(
  room: HubRoom,
  digest: GridRoomDigest | undefined,
  worktreeState: string,
): string {
  const progress = digest?.progress
  const time =
    progress === undefined || progress.kind === "none"
      ? []
      : [[progress.elapsed, progress.estimate].filter((part) => part !== undefined).join("・")]
  const keys =
    room.number <= 9 ? `格子で ${String(room.number)}・⌃⌥${String(room.number)}で開く` : "キーなし"
  return [
    ...(digest === undefined ? [] : [digest.speaker]),
    room.detail,
    ...(worktreeState === "" ? [] : [worktreeState]),
    ...time,
    ...(room.owner.kind === "external" ? [EXTERNAL_ROOM_NOTE] : []),
    `${keys}。${KEY_RELAY_NOTE}`,
  ].join("\n")
}
