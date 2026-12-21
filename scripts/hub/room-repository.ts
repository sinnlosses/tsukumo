// 部屋の cwd が属するリポジトリを git で読む。`git` だけを呼ぶ。

import { basename, dirname } from "node:path"

import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import { queryGitCommonDirectory } from "../shared/git-query.ts"
import type { RoomRepository } from "./room-grid.ts"

/** 表示の形（snapshot）を読み込むたびに部屋ごとに打つ git の、1回ごとの時間の上限。 */
export const ROOM_GIT_TIMEOUT_MS = 2000

/**
 * 共通ディレクトリが `.git` なら親、ほか（bare など）はそのままをリポジトリの根にする。
 * 作業ツリーと本体のチェックアウトは同じ根になる。git の外・失敗・時間切れは undefined。
 */
export function readRoomRepository(cwd: string, home: string): RoomRepository | undefined {
  const commonDirectory = queryGitCommonDirectory(cwd, { timeoutMs: ROOM_GIT_TIMEOUT_MS })
  if (commonDirectory === undefined || commonDirectory === "") {
    return undefined
  }
  const root = basename(commonDirectory) === ".git" ? dirname(commonDirectory) : commonDirectory
  return { name: basename(root), path: homeShortenedPath(root, home) }
}
