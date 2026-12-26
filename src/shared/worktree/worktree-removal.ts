// 作業ツリーを消す前の検査と、消す頼みの形。

import { z } from "zod"

import type { RoomStatus } from "../session/conversation-moment.ts"
import { sessionSlotSchema } from "../session/session-slot.ts"

/** 検査1つの行。`none` は良し悪しを付けない行。 */
const worktreeCheckSchema = z.object({
  mark: z.enum(["ok", "warn", "ng", "none"]),
  label: z.string(),
  detail: z.string(),
})

export type WorktreeCheck = Readonly<z.infer<typeof worktreeCheckSchema>>

const inspectedSessionSchema = z.object({
  slot: sessionSlotSchema,
  status: z.enum([
    "awaiting-answer",
    "working",
    "failed",
    "done",
    "stopped",
    "none",
  ]) satisfies z.ZodType<RoomStatus>,
})

export type InspectedSession = Readonly<z.infer<typeof inspectedSessionSchema>>

/** 画面が見た検査の印。消す頼みが送り返し、サーバが検査し直した結果と比べる。 */
const seenInspectionSchema = z.object({
  /** 未コミットの変更の、状態とパスの集まりのダイジェスト。読めなければ空。 */
  uncommittedDigest: z.string(),
  uncommittedCount: z.number(),
  /** 作業ツリーの中で開いているセッション。 */
  sessions: z.array(inspectedSessionSchema).readonly(),
})

const worktreeInspectionSchema = z.object({
  checks: z.array(worktreeCheckSchema).readonly(),
  /** 消さない理由か、捨てる変更が戻せないことの注意。 */
  alert: z.string().optional(),
  /** 真なら、頼んでも消さない。 */
  blocked: z.boolean(),
  /** 閉じるセッションと捨てる変更の有無を言う、消すボタンの語。 */
  submitLabel: z.string(),
  seen: seenInspectionSchema,
})

export type WorktreeInspection = Readonly<z.infer<typeof worktreeInspectionSchema>>

/** `refused` は、検査するまでもなく消せない作業ツリー。 */
export const inspectWorktreeReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("inspected"), inspection: worktreeInspectionSchema }),
  z.object({ kind: z.literal("refused"), reason: z.string() }),
])

export type InspectWorktreeReply = Readonly<z.infer<typeof inspectWorktreeReplySchema>>

export const removeWorktreeRequestSchema = z.object({
  path: z.string(),
  /** 未コミットの変更を捨てる同意。 */
  discard: z.boolean(),
  seen: seenInspectionSchema,
})

export type RemoveWorktreeRequest = Readonly<z.infer<typeof removeWorktreeRequestSchema>>

export const removeWorktreeReplySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("removed"),
    /** ブランチを残したときの、その理由。 */
    notice: z.string().optional(),
  }),
  /** 作業ツリーは残っている。`inspection` は検査し直した結果で、検査するまでもなく消せないときは無い。 */
  z.object({
    kind: z.literal("kept"),
    reason: z.string(),
    inspection: worktreeInspectionSchema.optional(),
  }),
])

export type RemoveWorktreeReply = Readonly<z.infer<typeof removeWorktreeReplySchema>>
