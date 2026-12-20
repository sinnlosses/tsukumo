// ハブのページからの部屋の操作（追加・停止・起こし直し・ログを開く）の本文を境界で parse し、答えの状態コードと本文を決める。外の世界に触らない。

import { isAbsolute, join, resolve } from "node:path"

import { z } from "zod"

import type { HostResult } from "../../src/server/host/core/host.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import type { RestartChildResult, StopChildResult } from "./spawn-children.ts"
import type { RepositoryWorktree } from "./worktree-list.ts"

const HOME_PREFIX = "~/"

/** 追加の場所。`worktree` は部屋の無い作業ツリーのパス、`directory` は利用者が入れたパス。 */
const addRoomRequestSchema = z.discriminatedUnion("place", [
  z.object({ place: z.literal("worktree"), path: z.string() }),
  z.object({ place: z.literal("directory"), path: z.string() }),
])

type AddRoomRequest = Readonly<z.infer<typeof addRoomRequestSchema>>

/** 追加の場所を受けるかを決めるのに要るもの。`worktrees` はその時点の部屋の無い作業ツリー。 */
type AddRoomContext = {
  readonly worktrees: readonly RepositoryWorktree[]
  readonly home: string
  readonly isDirectory: (path: string) => boolean
}

type AddRoomCwd =
  | { readonly kind: "ok"; readonly cwd: string }
  | { readonly kind: "invalid"; readonly reason: string }

/** 答えの状態コードと、ページが行の結果の置き場にそのまま出す本文。 */
export type RoomOperationReply = {
  readonly status: number
  readonly body: string
}

export const ROOM_MISSING = "部屋が見つからない（再読み込みで並べ直す）"

export const HUB_STOPPING = "ハブは止めている最中"

/**
 * 本文（上限を超えたら undefined）を parse して、子を起こす cwd を決める。
 * `worktree` はその時点の部屋の無い作業ツリーのパスと一致するものだけ、
 * `directory` は絶対パスか `~/` で始まるパス（利用者のホームに展開）で、実在するディレクトリだけを受ける。
 */
export function parseAddRoomBody(body: string | undefined, context: AddRoomContext): AddRoomCwd {
  if (body === undefined) {
    return { kind: "invalid", reason: "本文が大きすぎる" }
  }
  const request = parseJsonWith(addRoomRequestSchema, body)
  return request === undefined
    ? { kind: "invalid", reason: "本文の形が違う" }
    : resolveAddRoomCwd(request, context)
}

/** 追加と起こし直しの答え。追加の結果は `started` と `hub-stopping` だけ。 */
export function startRoomReply(result: RestartChildResult): RoomOperationReply {
  switch (result.kind) {
    case "started":
      return { status: 202, body: "起こしている" }
    case "busy":
      return { status: 409, body: "止めている最中（終わってから起こし直す）" }
    case "missing":
      return { status: 404, body: ROOM_MISSING }
    case "hub-stopping":
      return { status: 503, body: HUB_STOPPING }
  }
}

export function stopRoomReply(result: StopChildResult): RoomOperationReply {
  switch (result) {
    case "stopped":
      return { status: 200, body: "止めた" }
    case "dismissed":
      return { status: 200, body: "行を消した" }
    case "missing":
      return { status: 404, body: ROOM_MISSING }
  }
}

/** ログを開いた結果の答え。開けたかどうかに関わらず本文にログのパスを出す。 */
export function openRoomLogReply(logPath: string, opened: HostResult): RoomOperationReply {
  return opened.kind === "ok"
    ? { status: 200, body: `ログを開いた: ${logPath}` }
    : { status: 502, body: `ログを開けなかった（${opened.reason}）: ${logPath}` }
}

function resolveAddRoomCwd(request: AddRoomRequest, context: AddRoomContext): AddRoomCwd {
  switch (request.place) {
    case "worktree":
      return context.worktrees.some((worktree) => worktree.path === request.path)
        ? { kind: "ok", cwd: request.path }
        : { kind: "invalid", reason: `部屋の無い作業ツリーでない: ${request.path}` }
    case "directory": {
      const expanded = request.path.startsWith(HOME_PREFIX)
        ? join(context.home, request.path.slice(HOME_PREFIX.length))
        : request.path
      if (!isAbsolute(expanded)) {
        return { kind: "invalid", reason: "絶対パスか ~/ で始まるパスで入れる" }
      }
      const cwd = resolve(expanded)
      return context.isDirectory(cwd)
        ? { kind: "ok", cwd }
        : { kind: "invalid", reason: `実在するディレクトリでない: ${cwd}` }
    }
  }
}
