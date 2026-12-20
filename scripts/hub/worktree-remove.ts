// 作業ツリーを消せるかの判定、検査し直したときに消すかの判定、消す中身と決着の形と、消したあとの知らせ。外の世界に触らない。
// git の検査の結果は `worktreeChecks` の組からだけ読み、ダイアログの表示と食い違わないようにする。

import { z } from "zod"

import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import type { PlacedWorktree, RepositoryWorktrees } from "./room-group.ts"
import type { RoomSlot } from "./room-slot.ts"
import {
  checksBlock,
  uncommittedDigest,
  type WorktreeChecks,
  type WorktreeGitInspection,
  type WorktreeRooms,
  worktreeChecks,
} from "./worktree-inspect.ts"
import { owningWorktree } from "./worktree-list.ts"

const inspectWorktreeRequestSchema = z.object({ path: z.string() })

/** 削除の要求。`seen` はダイアログに出した状態の印（`RemovalSeen`）。 */
const removeWorktreeRequestSchema = z.object({
  path: z.string(),
  discard: z.boolean(),
  seen: z.object({
    uncommittedDigest: z.string(),
    uncommittedCount: z.number().int().nonnegative(),
    roomChildren: z.array(z.number().int()),
  }),
})

type RemoveWorktreeRequest = Readonly<z.infer<typeof removeWorktreeRequestSchema>>

type ParsedBody<T> =
  | { readonly kind: "ok"; readonly request: T }
  | { readonly kind: "invalid"; readonly reason: string }

/** 検査し直した結果で消すか。`stop` は先に止める子、`branch` は消したあとに `git branch -d` を打つ枝。 */
export type RemovalDecision =
  | { readonly kind: "refuse"; readonly reason: string }
  | {
      readonly kind: "remove"
      readonly stop: readonly number[]
      readonly force: boolean
      readonly branch?: string
    }

/**
 * 消す中身。`repositoryCwd` は本体のチェックアウト、`force` は `git worktree remove --force` の印、
 * `branch` は消したあとに `git branch -d` を打つ枝（マージ済みのときだけ）。
 */
export type WorktreeRemoval = {
  readonly repositoryCwd: string
  readonly path: string
  readonly force: boolean
  readonly branch?: string
}

/** 消した決着。`branchRefusal` は `git branch -d` が断った理由の1行（枝は残っている）。 */
export type WorktreeRemovalOutcome =
  | { readonly kind: "removed"; readonly branchRefusal?: string }
  | { readonly kind: "failed"; readonly message: string }

/** 消せる作業ツリーと、その本体のチェックアウトと部屋。`fixed` は検査の前に断る理由。 */
export type WorktreeRemovability =
  | {
      readonly kind: "removable"
      readonly repositoryCwd: string
      readonly worktree: PlacedWorktree
      readonly rooms: WorktreeRooms
    }
  | { readonly kind: "fixed"; readonly status: 400 | 409; readonly reason: string }

/** 消せるかを決めるのに要るもの。`hubCheckout` はハブ自身を起こしたチェックアウトの根（realpath）。 */
export type RemovabilityContext = {
  readonly repositories: readonly RepositoryWorktrees[]
  readonly slots: readonly RoomSlot[]
  readonly hubCheckout: string
}

/**
 * パスが git の作業ツリーの一覧のどれかと一致し、消せないもの（ADR 0162「消せないもの」）に当たらないか。
 * 理由は表の上から順に見て、一覧に無いパスだけ 400 にする。
 */
export function worktreeRemovability(
  path: string,
  context: RemovabilityContext,
): WorktreeRemovability {
  const entry = context.repositories.find(({ worktrees }) =>
    worktrees.some((worktree) => worktree.path === path),
  )
  const worktree = entry?.worktrees.find((candidate) => candidate.path === path)
  const [main] = entry?.worktrees ?? []
  if (entry === undefined || worktree === undefined || main === undefined) {
    return { kind: "fixed", status: 400, reason: `並べている作業ツリーでない: ${path}` }
  }
  const rooms = worktreeRoomsOf(worktree, context.slots)
  const refusal = refusalOf(entry, worktree, rooms, context.hubCheckout)
  return refusal === undefined
    ? { kind: "removable", repositoryCwd: main.path, worktree, rooms }
    : { kind: "fixed", status: 409, reason: refusal }
}

/** 並べている作業ツリーのうち、`worktreeRemovability` が消せるとしたもののパス（一覧の順）。 */
export function removableWorktreePaths(context: RemovabilityContext): readonly string[] {
  return context.repositories
    .flatMap(({ worktrees }) => worktrees)
    .filter(({ path }) => worktreeRemovability(path, context).kind === "removable")
    .map(({ path }) => path)
}

/** パスに当たる作業ツリーの部屋を、読み直した一覧と行から組む。一覧に無ければ部屋は無い。 */
export function worktreeRoomsAt(
  path: string,
  context: Omit<RemovabilityContext, "hubCheckout">,
): WorktreeRooms {
  const worktree = context.repositories
    .flatMap(({ worktrees }) => worktrees)
    .find((candidate) => candidate.path === path)
  return worktree === undefined
    ? { spawned: [], external: [], failed: [] }
    : worktreeRoomsOf(worktree, context.slots)
}

/** 検査の口の本文 `{ path }`。上限を超えた本文は undefined で受ける。 */
export function parseInspectWorktreeBody(body?: string): ParsedBody<{ readonly path: string }> {
  return parseBody(inspectWorktreeRequestSchema, body)
}

/** 削除の口の本文 `{ path, discard, seen }`。上限を超えた本文は undefined で受ける。 */
export function parseRemoveWorktreeBody(body?: string): ParsedBody<RemoveWorktreeRequest> {
  return parseBody(removeWorktreeRequestSchema, body)
}

/**
 * 検査し直した結果で消すかを決める。消さない理由（`checksBlock`）→ ダイアログに出したあとの食い違いの順に断る。
 * `force` は捨てる項目があるか、初期化したサブモジュールがあるときだけ（どちらも断る理由を通ったあと）。
 */
export function removalDecision(
  inspection: { readonly git: WorktreeGitInspection; readonly rooms: WorktreeRooms },
  request: RemoveWorktreeRequest,
): RemovalDecision {
  const checks = worktreeChecks(inspection.git)
  const reason =
    checksBlock(checks) ?? mismatchOf(checks.uncommitted.entries, inspection.rooms, request)
  if (reason !== undefined) {
    return { kind: "refuse", reason }
  }
  const { deleteAfter } = checks.branch
  return {
    kind: "remove",
    stop: inspection.rooms.spawned.map(({ child }) => child),
    force: checks.uncommitted.entries.length > 0 || checks.submodules.initialized > 0,
    ...(deleteAfter === undefined ? {} : { branch: deleteAfter }),
  }
}

/** 枝を残したときの、消したあとの知らせ。枝を消した・枝が無いときは空。 */
export function removalNotice(
  git: WorktreeGitInspection,
  outcome: Extract<WorktreeRemovalOutcome, { readonly kind: "removed" }>,
): string {
  const { branch } = git
  switch (branch.kind) {
    case "unmerged":
      return `ブランチ ${branch.name} は残した（${git.defaultBranch} にマージしていない）`
    case "default":
      return `ブランチ ${branch.name} は既定のブランチなので残した`
    case "unreadable":
      return `ブランチ ${branch.name} は残した（マージを確かめられなかった）`
    case "merged":
      return outcome.branchRefusal === undefined
        ? ""
        : `ブランチ ${branch.name} は残した（git branch -d が断った: ${outcome.branchRefusal}）`
    case "detached":
      return ""
  }
}

/** 作業ツリーに当たる行（`worktree.cwds`）を、止める相手・外の部屋・失敗の行に分ける。 */
function worktreeRoomsOf(worktree: PlacedWorktree, slots: readonly RoomSlot[]): WorktreeRooms {
  const own = slots.filter((slot) =>
    worktree.cwds.includes(slot.kind === "running" ? slot.room.cwd : slot.cwd),
  )
  return {
    spawned: own.flatMap((slot) => {
      if (slot.kind === "running") {
        const { owner, room } = slot
        return owner.kind === "spawned"
          ? [{ child: owner.child.index, name: room.name, port: room.port }]
          : []
      }
      return slot.kind === "starting" ? [{ child: slot.index, name: slot.worktree }] : []
    }),
    external: own.flatMap((slot) =>
      slot.kind === "running" && slot.owner.kind === "external"
        ? [{ name: slot.room.name, port: slot.room.port }]
        : [],
    ),
    failed: own.flatMap((slot) => (slot.kind === "failed" ? [slot.index] : [])),
  }
}

function refusalOf(
  entry: RepositoryWorktrees,
  worktree: PlacedWorktree,
  rooms: WorktreeRooms,
  hubCheckout: string,
): string | undefined {
  if (entry.lanesUnreadable === true) {
    return "tw のレーンを読めず、レーンの作業ツリーか確かめられないので消さない"
  }
  if (entry.worktrees[0]?.path === worktree.path) {
    return "リポジトリの本体のチェックアウトは消さない"
  }
  if (worktree.lane !== undefined) {
    return `レーンの作業ツリー（${worktree.lane.task}）は tw が管理するので消さない`
  }
  if (owningWorktree(entry.worktrees, hubCheckout)?.path === worktree.path) {
    return "ハブを起こしたチェックアウトは消さない（消すとハブが部屋を起こせなくなる）"
  }
  if (rooms.external.length > 0) {
    return externalRefusal(rooms)
  }
  return undefined
}

/** 未コミットの変更の指紋（件数は文にだけ使う）→ 捨てる指示 → 開いたあとに起きた部屋 → 外の部屋の順に見る。 */
function mismatchOf(
  entries: WorktreeChecks["uncommitted"]["entries"],
  rooms: WorktreeRooms,
  request: RemoveWorktreeRequest,
): string | undefined {
  const { seen } = request
  if (uncommittedDigest(entries) !== seen.uncommittedDigest) {
    return `ダイアログを開いたあとに未コミットの変更が変わった（${String(seen.uncommittedCount)} → ${String(entries.length)} ファイル）。開き直して確かめる`
  }
  if (entries.length > 0 && !request.discard) {
    return `未コミットの変更がある（${String(entries.length)} ファイル）のに、捨てる指示が無い。開き直して確かめる`
  }
  const started = rooms.spawned.filter(({ child }) => !seen.roomChildren.includes(child))
  if (started.length > 0) {
    return `ダイアログを開いたあとに部屋が起きた（${started.map(({ name }) => name).join("・")}）。開き直して確かめる`
  }
  return rooms.external.length > 0 ? externalRefusal(rooms) : undefined
}

function externalRefusal(rooms: WorktreeRooms): string {
  return `外の部屋（${rooms.external.map(({ name }) => name).join("・")}）が動いているので消さない`
}

function parseBody<T>(schema: z.ZodType<T>, body?: string): ParsedBody<T> {
  if (body === undefined) {
    return { kind: "invalid", reason: "本文が大きすぎる" }
  }
  const request = parseJsonWith(schema, body)
  return request === undefined
    ? { kind: "invalid", reason: "本文の形が違う" }
    : { kind: "ok", request }
}
