// ハブのページが操作の口へ送る本文と、口から受ける検査・版の答えの形。
// ページが作ってサーバが parse する形と、サーバが作ってページが parse する形を、ここの schema 1つから引く。

import { z } from "zod"

/** 追加の場所。`worktree` は部屋の無い作業ツリーのパス、`directory` は利用者が入れたパス。 */
export const addRoomRequestSchema = z.discriminatedUnion("place", [
  z.object({ place: z.literal("worktree"), path: z.string() }),
  z.object({ place: z.literal("directory"), path: z.string() }),
])

/** 作業ツリーの作成。`repository` は並べているリポジトリの `RoomRepository.path`。 */
export const createWorktreeRequestSchema = z.object({
  repository: z.string(),
  name: z.string(),
  branch: z.string(),
  base: z.string(),
  install: z.boolean(),
})

export const inspectWorktreeRequestSchema = z.object({ path: z.string() })

const removalSeenSchema = z.object({
  uncommittedDigest: z.string(),
  uncommittedCount: z.number().int().nonnegative(),
  roomChildren: z.array(z.number().int()),
})

/** 削除の要求。`seen` はダイアログに出した状態の印で、サーバが検査し直した結果と比べる。 */
export const removeWorktreeRequestSchema = z.object({
  path: z.string(),
  discard: z.boolean(),
  seen: removalSeenSchema,
})

/** 検査の行の印。`none` は消えるものが無く、`ok` の色で「–」を描く。 */
const checkMarkSchema = z.enum(["ok", "warn", "ng", "none"])

const checkRowSchema = z.object({ mark: checkMarkSchema, label: z.string(), detail: z.string() })

/**
 * 削除のダイアログに出すもの。部屋の行はページが状態の語を足して組むので並びだけを持つ。
 * `discard` は捨てる指示を送るか、`blocked` は消さない印（押すボタンを止める）。
 */
export const hubWorktreeInspectionSchema = z.object({
  rooms: z.array(z.object({ name: z.string(), port: z.number().optional() })),
  rows: z.array(checkRowSchema),
  submit: z.string(),
  discard: z.boolean(),
  alert: z.string().optional(),
  blocked: z.boolean(),
  seen: removalSeenSchema,
})

export const hubRevisionSchema = z.object({ revision: z.number() })

export type AddRoomRequest = z.infer<typeof addRoomRequestSchema>

export type CreateWorktreeRequest = z.infer<typeof createWorktreeRequestSchema>

export type RemoveWorktreeRequest = z.infer<typeof removeWorktreeRequestSchema>

export type CheckMark = z.infer<typeof checkMarkSchema>

export type CheckRow = z.infer<typeof checkRowSchema>

export type HubWorktreeInspection = z.infer<typeof hubWorktreeInspectionSchema>

/** ページから送る操作1つ。`route` は `HUB_ROUTE_PATHS` の鍵。 */
export type HubOperationRequest =
  | {
      readonly route: "stop-room" | "restart-room" | "open-room-log"
      readonly child: number
    }
  | { readonly route: "add-room"; readonly body: AddRoomRequest }
  | { readonly route: "create-worktree"; readonly body: CreateWorktreeRequest }
  | { readonly route: "remove-worktree"; readonly body: RemoveWorktreeRequest }
  | { readonly route: "stop-all" }

/** 口の答えの本文（trim した字）。届かなかったときは `refused` に畳む。 */
export type HubOperationReply =
  | { readonly kind: "accepted"; readonly text: string }
  | { readonly kind: "refused"; readonly text: string }
