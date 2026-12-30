// サイドバーのセッションの行の状態と、状態ごとの描き分けの表（`docs/architecture/screen-design/session-sidebar.md`「行」）。

import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"
import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { isCompletionSeen, type SeenCompletions } from "../../../../domain/seen-completion.ts"

/** `done-quiet` は、見終わったか進みの無い、目立たせない完了。 */
export type RowStanding = Exclude<RoomStatus, "none"> | "done-quiet" | "idle"

export type RowEmphasis = "strong" | "weak"

/** 状態の図柄と語。`spoken` の語は画面に出さず、読み上げにだけ残す。 */
export type RowStatusFace = {
  readonly mark:
    | { readonly kind: "glyph"; readonly text: string }
    | { readonly kind: "spinner" }
    | { readonly kind: "none" }
  readonly label: string
  readonly word: "shown" | "spoken"
}

type RowStandingFace = {
  readonly status: RowStatusFace
  readonly name: RowEmphasis
  /** 1段目の時間。`waited` は待たせた時間、`settled` は終わってからの時間。 */
  readonly time: "elapsed" | "waited" | "settled" | "none"
  /** 位置とフェーズの名前の段を出すか。 */
  readonly phase: boolean
  /** `reason` は、吹き出しの代わりに止まった理由を出す。 */
  readonly bubble: "speech" | "reason" | "none"
}

export const ROW_STANDINGS = {
  "awaiting-answer": {
    status: glyphStatus("awaiting-answer", "shown"),
    name: "strong",
    time: "waited",
    phase: true,
    bubble: "speech",
  },
  failed: {
    status: glyphStatus("failed", "shown"),
    name: "strong",
    time: "settled",
    phase: true,
    bubble: "reason",
  },
  done: {
    status: glyphStatus("done", "shown"),
    name: "strong",
    time: "settled",
    phase: false,
    bubble: "speech",
  },
  "done-quiet": {
    status: glyphStatus("done", "spoken"),
    name: "weak",
    time: "settled",
    phase: false,
    bubble: "none",
  },
  working: {
    status: { mark: { kind: "spinner" }, label: ROOM_STATUS_MARKS.working.label, word: "spoken" },
    name: "weak",
    time: "elapsed",
    phase: true,
    bubble: "speech",
  },
  stopped: {
    status: glyphStatus("stopped", "shown"),
    name: "weak",
    time: "settled",
    phase: true,
    bubble: "none",
  },
  idle: {
    status: { mark: { kind: "none" }, label: "待機中", word: "shown" },
    name: "weak",
    time: "none",
    phase: false,
    bubble: "none",
  },
} as const satisfies Record<RowStanding, RowStandingFace>

export function rowStandingOf(
  overview: Pick<SessionOverview, "slot" | "status" | "progress">,
  seen: SeenCompletions,
): RowStanding {
  switch (overview.status) {
    case "none":
      return "idle"
    case "done":
      return overview.progress.kind === "none" || isCompletionSeen(seen, overview)
        ? "done-quiet"
        : "done"
    case "awaiting-answer":
    case "failed":
    case "stopped":
    case "working":
      return overview.status
  }
}

function glyphStatus(
  status: keyof typeof ROOM_STATUS_MARKS,
  word: RowStatusFace["word"],
): RowStatusFace {
  const { mark, label } = ROOM_STATUS_MARKS[status]
  return { mark: { kind: "glyph", text: mark }, label, word }
}
