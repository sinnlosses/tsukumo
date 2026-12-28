// 作業ツリーを作る頼みの形と、作っている最中・失敗の作業ツリーの形。

import { z } from "zod"

/** 作る段。`open` は、作った作業ツリーにセッションを加えているところ。 */
const creationStepSchema = z.enum(["fetch", "add", "install", "open"])

export type CreationStep = z.infer<typeof creationStepSchema>

const worktreeCreationStateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("creating"), step: creationStepSchema }),
  z.object({ kind: z.literal("creation-failed"), message: z.string() }),
])

/** `id` は受けた頼みごとに違い、同じ `place` での作り直しを見分ける。`place` は作る作業ツリーのパス。 */
export const worktreeCreationSchema = z.object({
  id: z.number(),
  place: z.string(),
  name: z.string(),
  state: worktreeCreationStateSchema,
})

export type WorktreeCreation = Readonly<z.infer<typeof worktreeCreationSchema>>

/** 既定の名前を決めた並び（`<base>-<番号>`）と、今ある番号の範囲。 */
const worktreeSeriesSchema = z.object({ base: z.string(), min: z.number(), max: z.number() })

export type WorktreeSeries = Readonly<z.infer<typeof worktreeSeriesSchema>>

const creationChoiceSchema = z.object({
  repository: z.object({ name: z.string(), path: z.string() }),
  /** 既定の名前。既にある作業ツリー・ブランチ・置き場とは重ならない。 */
  name: z.string(),
  series: worktreeSeriesSchema.optional(),
  /** 置き場の親。 */
  parent: z.string(),
  /** 元にできるブランチ。先頭が既定。 */
  branches: z.array(z.string()).readonly(),
  hasLockfile: z.boolean(),
})

/** リポジトリ1つの、作る欄の既定と選択肢。 */
export type CreationChoice = Readonly<z.infer<typeof creationChoiceSchema>>

/** 作れるリポジトリだけを並べる。 */
export const creationChoicesSchema = z.array(creationChoiceSchema).readonly()

/** 置き場はサーバが組むので、画面からは名前だけを受ける。 */
export const createWorktreeRequestSchema = z.object({
  /** 一覧にあるリポジトリのパス。 */
  repository: z.string(),
  name: z.string(),
  branch: z.string(),
  base: z.string(),
  install: z.boolean(),
  /** 偽なら作業ツリーを作るだけで、セッションは加えない。 */
  startSession: z.boolean(),
})

export type CreateWorktreeRequest = Readonly<z.infer<typeof createWorktreeRequestSchema>>

export const createWorktreeReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), id: z.number(), place: z.string() }),
  z.object({ kind: z.literal("refused"), reason: z.string() }),
])

export type CreateWorktreeReply = Readonly<z.infer<typeof createWorktreeReplySchema>>
