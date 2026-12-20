// `tw status --lanes` の出力を読み、作業ツリーの並びにレーンを入れ子で当てる。外の世界に触らない。

import type { RepositoryWorktree, WorktreeLane } from "./worktree-list.ts"

/** 登録簿のレーン1つ。 */
export type Lane = {
  readonly task: string
  readonly state: "ACTIVE" | "LEFTOVER" | "GONE"
  readonly worktree: string
  readonly origin: string
}

const LANE_STATES = ["ACTIVE", "LEFTOVER", "GONE"] as const

/** `LANE\t<タスク ID>\t<状態>\t<作業ツリー>\t<起点>` の行を読む。形が違う行・列が足りない行・知らない状態は落とす。 */
export function parseLanes(output: string): readonly Lane[] {
  return output.split("\n").flatMap((line): Lane[] => {
    const [kind, task, state, worktree, origin, ...rest] = line.split("\t")
    if (
      kind !== "LANE" ||
      task === undefined ||
      state === undefined ||
      !isLaneState(state) ||
      worktree === undefined ||
      origin === undefined ||
      rest.length > 0 ||
      task === "" ||
      worktree === "" ||
      origin === ""
    ) {
      return []
    }
    return [{ task, state, worktree, origin }]
  })
}

/**
 * `ACTIVE`・`LEFTOVER` のレーンの作業ツリーを、起点の作業ツリーの直後（レーンの並びの順）へ移して `lane` をつける。
 * `GONE`・起点か作業ツリーが並びに無い・起点がほかのレーンの作業ツリーのレーンは入れ子にせず、並びのまま置く。
 * 作業ツリーのパスとレーンのパスは同じ形（realpath）にそろえてから渡す。
 */
export function attachLanes<T extends RepositoryWorktree>(
  worktrees: readonly T[],
  lanes: readonly Lane[],
): readonly T[] {
  const paths = new Set(worktrees.map(({ path }) => path))
  const candidates = lanes
    .filter(isNestable)
    .filter(
      (lane) => lane.worktree !== lane.origin && paths.has(lane.worktree) && paths.has(lane.origin),
    )
  const laneWorktrees = new Set(candidates.map(({ worktree }) => worktree))
  const nested = candidates.filter(
    (lane, index) =>
      !laneWorktrees.has(lane.origin) &&
      candidates.findIndex(({ worktree }) => worktree === lane.worktree) === index,
  )
  const nestedPaths = new Set(nested.map(({ worktree }) => worktree))
  return worktrees
    .filter(({ path }) => !nestedPaths.has(path))
    .flatMap((worktree) => [
      worktree,
      ...nested
        .filter((lane) => lane.origin === worktree.path)
        .flatMap((lane) => {
          const found = worktrees.find(({ path }) => path === lane.worktree)
          return found === undefined
            ? []
            : [{ ...found, lane: { task: lane.task, state: lane.state } }]
        }),
    ])
}

function isLaneState(value: string): value is Lane["state"] {
  return LANE_STATES.some((state) => state === value)
}

function isNestable(lane: Lane): lane is Lane & { readonly state: WorktreeLane["state"] } {
  return lane.state !== "GONE"
}
