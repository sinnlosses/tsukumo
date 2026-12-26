// `tw status --lanes` の出力を読み、作業ツリーの並びの中でレーンを起点の直後へ移す。

import { uniqueBy } from "remeda"

import type { WorktreeLane } from "../../../shared/worktree/worktree-list.ts"
import type { ListedWorktree } from "./repository-worktree.ts"

/** レーンの登録1つ。 */
export type RegisteredLane = {
  readonly task: string
  readonly state: "ACTIVE" | "LEFTOVER" | "GONE"
  readonly worktree: string
  readonly origin: string
}

export type LanedWorktree = ListedWorktree & { readonly lane?: WorktreeLane }

type LivingLane = RegisteredLane & { readonly state: WorktreeLane["state"] }

const LANE_STATES = ["ACTIVE", "LEFTOVER", "GONE"] as const

/** `LANE\t<タスク ID>\t<状態>\t<作業ツリー>\t<起点>` の行を読む。形が違う行・知らない状態は落とす。 */
export function parseLanes(output: string): readonly RegisteredLane[] {
  return output.split("\n").flatMap((line): RegisteredLane[] => {
    const [kind, task = "", state = "", worktree = "", origin = "", ...rest] = line.split("\t")
    if (
      kind !== "LANE" ||
      !isLaneState(state) ||
      rest.length > 0 ||
      [task, worktree, origin].includes("")
    ) {
      return []
    }
    return [{ task, state, worktree, origin }]
  })
}

/**
 * `ACTIVE`・`LEFTOVER` のレーンの作業ツリーに `lane` をつけ、起点の作業ツリーの直後（レーンの並びの順）へ移す。
 * 起点が並びに無いレーンと、起点がほかのレーンの作業ツリーのレーンは、並びのまま置く。
 * 作業ツリーのパスとレーンのパスは realpath にそろえてから渡す。
 */
export function attachLanes(
  worktrees: readonly ListedWorktree[],
  lanes: readonly RegisteredLane[],
): readonly LanedWorktree[] {
  const living = uniqueBy(
    lanes.filter(isLiving).filter(({ worktree, origin }) => worktree !== origin),
    ({ worktree }) => worktree,
  )
  const marked = worktrees.map((worktree): LanedWorktree => {
    const lane = living.find((candidate) => candidate.worktree === worktree.path)
    return lane === undefined
      ? worktree
      : { ...worktree, lane: { task: lane.task, state: lane.state } }
  })
  const moved = living.filter(({ origin }) =>
    marked.some(({ path, lane }) => path === origin && lane === undefined),
  )
  return marked
    .filter(({ path }) => !moved.some((lane) => lane.worktree === path))
    .flatMap((worktree) => [
      worktree,
      ...moved
        .filter(({ origin }) => origin === worktree.path)
        .flatMap((lane) => marked.filter(({ path }) => path === lane.worktree)),
    ])
}

function isLaneState(value: string): value is RegisteredLane["state"] {
  return LANE_STATES.some((state) => state === value)
}

function isLiving(lane: RegisteredLane): lane is LivingLane {
  return lane.state !== "GONE"
}
