// ハブのページからの部屋の操作（追加・停止・起こし直し・ログを開く）と作業ツリーの作成の本文を境界で parse し、答えの状態コードと本文を決める。外の世界に触らない。

import { basename, isAbsolute, join, resolve } from "node:path"

import { z } from "zod"

import type { HostResult } from "../../src/server/host/core/host.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import type { RepositoryWorktrees } from "./room-group.ts"
import type { RestartChildResult, StartChildResult, StopChildResult } from "./spawn-children.ts"
import { type CreationChoices, type WorktreeCreation, worktreeParent } from "./worktree-create.ts"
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

/** 作業ツリーの作成。`repository` は並べているリポジトリの `RoomRepository.path`。 */
const createWorktreeRequestSchema = z.object({
  repository: z.string(),
  name: z.string(),
  branch: z.string(),
  base: z.string(),
  install: z.boolean(),
})

/**
 * 作成を受けるかを決めるのに要るもの。`repositories` はその時点の並べているリポジトリ、`creating` はハブが作っている最中の置き場。
 * `readChoices`・`isBranchName`・`exists` は外の世界を読む関数で、呼ぶ側が渡す。
 */
type CreateWorktreeContext = {
  readonly repositories: readonly RepositoryWorktrees[]
  readonly readChoices: (repositoryCwd: string) => CreationChoices | undefined
  readonly isBranchName: (name: string, cwd: string) => boolean
  readonly exists: (path: string) => boolean
  readonly creating: readonly string[]
}

type CreateWorktreeResult =
  | { readonly kind: "ok"; readonly creation: WorktreeCreation }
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

/**
 * 本文（上限を超えたら undefined）を parse して、作る中身を決める。リポジトリは並べているものとの一致、
 * 名前とブランチ名は `git check-ref-format` に通る字（名前は `/` も断る）、元にするブランチはそのリポジトリにあるものだけを受け、
 * 既にあるブランチ・同じ名前の作業ツリー・既にある置き場・作っている最中の置き場と重なれば断る。
 */
export function parseCreateWorktreeBody(
  body: string | undefined,
  context: CreateWorktreeContext,
): CreateWorktreeResult {
  if (body === undefined) {
    return { kind: "invalid", reason: "本文が大きすぎる" }
  }
  const request = parseJsonWith(createWorktreeRequestSchema, body)
  if (request === undefined) {
    return { kind: "invalid", reason: "本文の形が違う" }
  }
  const entry = context.repositories.find(
    ({ repository }) => repository.path === request.repository,
  )
  const parent =
    entry === undefined ? undefined : worktreeParent(entry.repository.name, entry.worktrees)
  const [main] = entry?.worktrees ?? []
  if (entry === undefined || main === undefined || parent === undefined) {
    return { kind: "invalid", reason: `並べているリポジトリでない: ${request.repository}` }
  }
  if (request.name.includes("/") || !context.isBranchName(request.name, main.path)) {
    return { kind: "invalid", reason: `名前に使えない字がある: ${request.name}` }
  }
  if (!context.isBranchName(request.branch, main.path)) {
    return { kind: "invalid", reason: `ブランチ名に使えない字がある: ${request.branch}` }
  }
  const choices = context.readChoices(main.path)
  if (choices === undefined) {
    return { kind: "invalid", reason: "リポジトリのブランチを読めなかった" }
  }
  if (![...choices.localBranches, ...choices.remoteBranches].includes(request.base)) {
    return { kind: "invalid", reason: `元にするブランチが無い: ${request.base}` }
  }
  if (choices.localBranches.includes(request.branch)) {
    return { kind: "invalid", reason: `ブランチが既にある: ${request.branch}` }
  }
  if (entry.worktrees.some(({ path }) => basename(path) === request.name)) {
    return { kind: "invalid", reason: `同じ名前の作業ツリーがある: ${request.name}` }
  }
  const place = join(parent, request.name)
  if (context.creating.includes(place)) {
    return { kind: "invalid", reason: `同じ置き場に作業ツリーを作っている最中: ${place}` }
  }
  if (context.exists(place)) {
    return { kind: "invalid", reason: `置き場が既にある: ${place}` }
  }
  return {
    kind: "ok",
    creation: {
      repositoryCwd: main.path,
      name: request.name,
      branch: request.branch,
      base: request.base,
      place,
      install: request.install,
    },
  }
}

/** 作業ツリーの作成の答え。 */
export function createWorktreeReply(result: StartChildResult): RoomOperationReply {
  return result.kind === "started"
    ? { status: 202, body: "作業ツリーを作っている" }
    : { status: 503, body: HUB_STOPPING }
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
