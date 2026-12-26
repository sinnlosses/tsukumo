// 部屋の iframe から届いた知らせ（`GridRoomMessage` と様子の知らせ）を、ページの入力に読む境界。
// 送り主がどの部屋の iframe かは呼ぶ側が確かめ、その部屋の port とオリジンを渡す。

import { z } from "zod"

import { isAccentColor } from "../../../../../shared/character-pack/character-definition.ts"
import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"
import {
  GRID_JUMP_AWAITING_COMMAND,
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_SEGMENTS,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  type GridRoomDigest,
} from "../../../../lib/grid-key.ts"
import type { HubPageInput } from "./hub-page.ts"

export const roomStatusSchema = z.enum([
  "awaiting-answer",
  "working",
  "failed",
  "done",
  "stopped",
  "none",
] as const satisfies readonly RoomStatus[])

const roomProgressSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("shown"),
    segments: z.array(z.enum(GRID_ROOM_SEGMENTS)),
    position: z.string().optional(),
    headLabel: z.string(),
    elapsed: z.string(),
    estimate: z.string().optional(),
  }),
])

const roomDigestSchema = z.object({
  speaker: z.string(),
  faceUrl: z.string().optional(),
  accent: z.string().refine(isAccentColor).optional(),
  progress: roomProgressSchema,
  latestSpeech: z.string().optional(),
})

const roomMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(GRID_ROOM_READY_MESSAGE_KIND) }),
  z.object({ kind: z.literal(GRID_TOGGLE_MESSAGE_KIND) }),
  z.object({ kind: z.literal(GRID_ROOM_STATUS_MESSAGE_KIND), status: roomStatusSchema }),
  z.object({
    kind: z.literal(GRID_KEY_MESSAGE_KIND),
    digit: z.number().int().min(0).max(9).optional(),
    command: z.string().optional(),
  }),
  z.object({ kind: z.literal(GRID_ROOM_DIGEST_MESSAGE_KIND), digest: roomDigestSchema }),
])

/**
 * 形の合わない知らせは `none`。部屋の ⌥ の2度押しは送り主の部屋を開く入力にする。
 * 様子の顔の URL は、その部屋のオリジンのものだけを受ける。
 */
export function readRoomMessage(
  data: unknown,
  port: number,
  frameOrigin: string,
): HubPageInput | "none" {
  const parsed = roomMessageSchema.safeParse(data)
  if (!parsed.success) {
    return "none"
  }
  const message = parsed.data
  switch (message.kind) {
    case GRID_ROOM_READY_MESSAGE_KIND:
      return { kind: "room-ready", port }
    case GRID_TOGGLE_MESSAGE_KIND:
      return { kind: "open", port }
    case GRID_ROOM_STATUS_MESSAGE_KIND:
      return { kind: "room-status", port, status: message.status }
    case GRID_KEY_MESSAGE_KIND:
      if (message.command === GRID_JUMP_AWAITING_COMMAND) {
        return { kind: "jump-awaiting" }
      }
      return message.digit === undefined ? "none" : { kind: "digit", digit: message.digit }
    case GRID_ROOM_DIGEST_MESSAGE_KIND: {
      const digest = roomDigestOf(message.digest, frameOrigin)
      return digest === "none" ? "none" : { kind: "room-digest", port, digest }
    }
  }
}

function roomDigestOf(
  digest: z.infer<typeof roomDigestSchema>,
  frameOrigin: string,
): GridRoomDigest | "none" {
  const { faceUrl } = digest
  return faceUrl === undefined || (URL.canParse(faceUrl) && new URL(faceUrl).origin === frameOrigin)
    ? digest
    : "none"
}
