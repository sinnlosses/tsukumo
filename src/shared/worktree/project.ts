// プロジェクト（一覧に加えた git のリポジトリ）を加える・外す頼みと、最近のプロジェクトの形。

import { z } from "zod"

const PROJECT_PATH_MAX_LENGTH = 4096

/** 加える頼みは絶対パスか `~/` で始まるパス、外す頼みは一覧のリポジトリのパス。 */
export const projectRequestSchema = z.object({
  path: z.string().max(PROJECT_PATH_MAX_LENGTH),
})

/** `path` は加えた本体の作業ツリーのパス。`reason` は定型文。 */
export const addProjectReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("added"), path: z.string() }),
  z.object({ kind: z.literal("refused"), reason: z.string() }),
])

export type AddProjectReply = Readonly<z.infer<typeof addProjectReplySchema>>

export const removeProjectReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("removed") }),
  z.object({ kind: z.literal("refused"), reason: z.string() }),
])

export type RemoveProjectReply = Readonly<z.infer<typeof removeProjectReplySchema>>

/** 外したプロジェクトを、新しく外した順に並べる。 */
export const recentProjectsSchema = z
  .array(z.object({ name: z.string(), path: z.string() }))
  .readonly()

export type RecentProjects = Readonly<z.infer<typeof recentProjectsSchema>>
