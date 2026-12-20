// 作業ツリーの検査と削除の口の答えを組む。外の世界には、受け取った読み直し・作業ツリーの口・子の停止を通してだけ触る。
// 消す手順は ADR 0162「消す手順」の正典どおり（検査し直し → 部屋を止める → 読み直して検査し直す → 消す）。

import type { RepositoryWorktrees } from "./room-group.ts"
import type { RoomSlot } from "./room-slot.ts"
import type { HubWorktrees } from "./worktree-create.ts"
import { inspectionView, type WorktreeGitInspection } from "./worktree-inspect.ts"
import {
  parseInspectWorktreeBody,
  parseRemoveWorktreeBody,
  removalDecision,
  removalNotice,
  type WorktreeRemovability,
  worktreeRemovability,
  worktreeRoomsAt,
} from "./worktree-remove.ts"

/** 子ごとに止まるのを待つ上限。子の停止が SIGKILL へ切り替わる 10 秒（`CHILD_STOP_GRACE_MS`）に 5 秒を足す。 */
const ROOM_STOP_LIMIT_MS = 15_000

const ROOM_NOT_STOPPED = "部屋が止まらなかったので消さなかった"

const ROOM_STOPPED_PREFIX = "部屋は止めた。"

/** 口の答え。`json` なら本文は JSON の字。 */
export type WorktreeRouteReply = {
  readonly status: number
  readonly body: string
  readonly json: boolean
}

/**
 * `read` は子の今・所在・作業ツリーの一覧（レーンつき）を読み直す。`hubCheckout` はハブ自身を起こしたチェックアウトの根。
 * `stopChild` はハブの子を止める（失敗の行は消す）。
 */
type WorktreeRemovalContext = {
  readonly read: () => {
    readonly repositories: readonly RepositoryWorktrees[]
    readonly slots: readonly RoomSlot[]
  }
  readonly hubCheckout: string
  readonly worktrees: Pick<HubWorktrees, "inspect" | "remove">
  readonly stopChild: (index: number) => Promise<unknown>
}

type Removable = Extract<WorktreeRemovability, { readonly kind: "removable" }>

type RemoveRequest = Extract<
  ReturnType<typeof parseRemoveWorktreeBody>,
  { readonly kind: "ok" }
>["request"]

/** 検査と削除の口の答えの手綱。本文は上限を超えたら undefined で受ける。消している最中のパスはこの閉包だけが持つ。 */
export function createWorktreeRemovalRoutes(context: WorktreeRemovalContext): {
  readonly inspect: (body?: string) => Promise<WorktreeRouteReply>
  readonly remove: (body?: string) => Promise<WorktreeRouteReply>
} {
  const removing = new Set<string>()
  const removabilityOf = (path: string): WorktreeRemovability =>
    worktreeRemovability(path, { ...context.read(), hubCheckout: context.hubCheckout })
  return {
    inspect: async (body) => {
      const parsed = parseInspectWorktreeBody(body)
      if (parsed.kind === "invalid") {
        return text(400, parsed.reason)
      }
      const target = removabilityOf(parsed.request.path)
      if (target.kind === "fixed") {
        return text(target.status, target.reason)
      }
      const git = await inspectTarget(context, target)
      return { status: 200, body: JSON.stringify(inspectionView(git, target.rooms)), json: true }
    },
    remove: async (body) => {
      const parsed = parseRemoveWorktreeBody(body)
      if (parsed.kind === "invalid") {
        return text(400, parsed.reason)
      }
      const { request } = parsed
      const target = removabilityOf(request.path)
      if (target.kind === "fixed") {
        return text(target.status, target.reason)
      }
      if (removing.has(request.path)) {
        return text(409, "同じ作業ツリーを消している最中")
      }
      removing.add(request.path)
      try {
        return await removeTarget(context, target, request)
      } finally {
        removing.delete(request.path)
      }
    },
  }
}

async function removeTarget(
  context: WorktreeRemovalContext,
  target: Removable,
  request: RemoveRequest,
): Promise<WorktreeRouteReply> {
  const first = removalDecision(
    { git: await inspectTarget(context, target), rooms: target.rooms },
    request,
  )
  if (first.kind === "refuse") {
    return text(409, first.reason)
  }
  const prefix = first.stop.length > 0 ? ROOM_STOPPED_PREFIX : ""
  const stopped = await Promise.all(
    first.stop.map((child) => settlesWithin(context.stopChild(child), ROOM_STOP_LIMIT_MS)),
  )
  const rooms = worktreeRoomsAt(request.path, context.read())
  const remaining = rooms.spawned.length + rooms.external.length
  if (stopped.includes(false) || (first.stop.length > 0 && remaining > 0)) {
    return text(409, ROOM_NOT_STOPPED)
  }
  const git = await inspectTarget(context, target)
  const decision = removalDecision({ git, rooms }, request)
  if (decision.kind === "refuse") {
    return text(409, `${prefix}${decision.reason}`)
  }
  const outcome = await context.worktrees.remove({
    repositoryCwd: target.repositoryCwd,
    path: request.path,
    force: decision.force,
    ...(decision.branch === undefined ? {} : { branch: decision.branch }),
  })
  if (outcome.kind === "failed") {
    return text(502, `${prefix}作業ツリーを消せなかった: ${outcome.message}`)
  }
  await Promise.all(rooms.failed.map((child) => context.stopChild(child)))
  return text(200, removalNotice(git, outcome))
}

function inspectTarget(
  context: WorktreeRemovalContext,
  { repositoryCwd, worktree }: Removable,
): Promise<WorktreeGitInspection> {
  return context.worktrees.inspect({
    repositoryCwd,
    path: worktree.path,
    ...(worktree.branch === undefined ? {} : { branch: worktree.branch }),
  })
}

/** `work` が `limitMs` までに決着したか（失敗も決着に数えない）。 */
function settlesWithin(work: Promise<unknown>, limitMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(false)
    }, limitMs)
    void work.then(
      () => {
        clearTimeout(timer)
        resolve(true)
      },
      () => {
        clearTimeout(timer)
        resolve(false)
      },
    )
  })
}

function text(status: number, body: string): WorktreeRouteReply {
  return { status, body, json: false }
}
