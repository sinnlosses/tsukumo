// 並べているリポジトリの作業ツリーの一覧を git で読み、部屋の無い作業ツリーを返す。`git` だけを呼ぶ。

import { realpathSync } from "node:fs"

import { uniqueBy } from "remeda"

import { queryGit } from "../shared/git-query.ts"
import { ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import type { RoomSlot } from "./room-slot.ts"
import { parseWorktreeList, type RepositoryWorktree, roomlessWorktrees } from "./worktree-list.ts"

/**
 * 並べているリポジトリごとに、その行の cwd の1つで作業ツリーの一覧を読み、行（動いている部屋・起動中・失敗）の無いものを返す。
 * 起動中・失敗の行も数えるので、同じ作業ツリーへ二重に起こさない。
 */
export function readRoomlessWorktrees(slots: readonly RoomSlot[]): readonly RepositoryWorktree[] {
  const places = slots.map((slot) =>
    slot.kind === "running"
      ? { cwd: slot.room.cwd, repository: slot.room.repository }
      : { cwd: slot.cwd, repository: slot.repository },
  )
  const representatives = uniqueBy(
    places.flatMap(({ cwd, repository }) =>
      repository === undefined ? [] : [{ cwd, repositoryPath: repository.path }],
    ),
    ({ repositoryPath }) => repositoryPath,
  )
  return roomlessWorktrees(
    representatives.flatMap(({ cwd }) => readRepositoryWorktrees(cwd)),
    places.map(({ cwd }) => realpathOrSelf(cwd)),
  )
}

/** `cwd` のリポジトリの作業ツリーの一覧。パスは realpath にそろえる。git の外・失敗・時間切れは空。 */
function readRepositoryWorktrees(cwd: string): readonly RepositoryWorktree[] {
  const output = queryGit(cwd, ["worktree", "list", "--porcelain", "-z"], {
    timeoutMs: ROOM_GIT_TIMEOUT_MS,
  })
  return parseWorktreeList(output ?? "").map((worktree) => ({
    ...worktree,
    path: realpathOrSelf(worktree.path),
  }))
}

function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    // 消えた・読めないパスは書かれたまま比べる
    return path
  }
}
