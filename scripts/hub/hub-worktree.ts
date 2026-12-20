// 並べているリポジトリの作業ツリーの一覧を git で読み、行（部屋・起動中・失敗）を作業ツリーに当てる。呼ぶ外のコマンドは `git` と、レーンを読む `tw`（`readLanes`）。

import { realpathSync } from "node:fs"

import { uniqueBy } from "remeda"

import { queryGit } from "../shared/git-query.ts"
import { attachLanes, type Lane } from "./lane-list.ts"
import { readLanes } from "./lane-read.ts"
import type { RepositoryWorktrees } from "./room-group.ts"
import { readRoomRepository, ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import type { RoomSlot } from "./room-slot.ts"
import { owningWorktree, parseWorktreeList, type RepositoryWorktree } from "./worktree-list.ts"

/**
 * 並べているリポジトリ（行の cwd のリポジトリと、ハブを打った cwd `hubCwd` のリポジトリ）ごとに、
 * その行の1つで作業ツリーの一覧を読み、作業ツリーごとに当たる行の cwd を付ける。
 * 一覧はまだ無い置き場を cwd にした行（作っている作業ツリー）では読めないので、行の `repositoryCwd` があればそこで読む。
 * 起動中・失敗の行も数えるので、同じ作業ツリーへ二重に起こさない。
 * `withLanes` のときだけ `tw status --lanes` を読み、レーンの作業ツリーを起点の直後へ入れ子にする（入れ子を描く口だけが要る）。
 * 読めなければレーンを当てずに並べ、`lanesUnreadable` を立てる。
 */
export function readRepositoryWorktrees(
  slots: readonly RoomSlot[],
  hubCwd: string,
  home: string,
  withLanes: boolean,
): readonly RepositoryWorktrees[] {
  const places = [
    ...slots.map((slot) =>
      slot.kind === "running"
        ? { cwd: slot.room.cwd, listCwd: slot.room.cwd, repository: slot.room.repository }
        : { cwd: slot.cwd, listCwd: slot.repositoryCwd ?? slot.cwd, repository: slot.repository },
    ),
    { cwd: hubCwd, listCwd: hubCwd, repository: readRoomRepository(hubCwd, home) },
  ]
  const slotCwds = places.slice(0, slots.length)
  return uniqueBy(
    places.flatMap(({ listCwd, repository }) =>
      repository === undefined ? [] : [{ listCwd, repository }],
    ),
    ({ repository }) => repository.path,
  ).map(({ listCwd, repository }) => {
    const worktrees = readWorktrees(listCwd)
    const own = slotCwds.filter((place) => place.repository?.path === repository.path)
    const placed = worktrees.map((worktree) => ({
      ...worktree,
      cwds: own
        .filter(
          (place) => owningWorktree(worktrees, realpathOrSelf(place.cwd))?.path === worktree.path,
        )
        .map((place) => place.cwd),
    }))
    const lanes = withLanes && worktrees[0] !== undefined ? readLanes(listCwd) : []
    return lanes === undefined
      ? { repository, worktrees: placed, lanesUnreadable: true }
      : { repository, worktrees: attachLanes(placed, lanes.map(realpathLane)) }
  })
}

/** 行の無い作業ツリー。 */
export function roomlessWorktreesOf(
  repositories: readonly RepositoryWorktrees[],
): readonly RepositoryWorktree[] {
  return repositories.flatMap(({ worktrees }) =>
    worktrees.flatMap(({ cwds, ...worktree }) => (cwds.length === 0 ? [worktree] : [])),
  )
}

/** `cwd` のリポジトリの作業ツリーの一覧。パスは realpath にそろえる。git の外・失敗・時間切れは空。 */
function readWorktrees(cwd: string): readonly RepositoryWorktree[] {
  const output = queryGit(cwd, ["worktree", "list", "--porcelain", "-z"], {
    timeoutMs: ROOM_GIT_TIMEOUT_MS,
  })
  return parseWorktreeList(output ?? "").map((worktree) => ({
    ...worktree,
    path: realpathOrSelf(worktree.path),
  }))
}

function realpathLane(lane: Lane): Lane {
  return { ...lane, worktree: realpathOrSelf(lane.worktree), origin: realpathOrSelf(lane.origin) }
}

function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    // 消えた・読めないパスは書かれたまま比べる
    return path
  }
}
