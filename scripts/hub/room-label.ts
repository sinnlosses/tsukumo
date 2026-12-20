// 部屋の見出しと title に載せる字。格子のマスの頭とサイドバーの行が読む。

import type { Room } from "./room-grid.ts"

/** 部屋の名前・作業ツリー名・ブランチ・ポートを全部並べた語。title に載せる。 */
export function roomDetail(room: Room): string {
  return [room.name, room.worktree, room.branch, String(room.port)]
    .filter((part): part is string => part !== undefined)
    .join(" ・ ")
}

/** 見出しで部屋の名前に添える作業ツリー名。ブランチは作業ツリー名と違うときだけ続ける。 */
export function roomPlace(room: Room): string {
  const branch = room.branch === room.worktree ? undefined : room.branch
  return [room.worktree, branch].filter((part): part is string => part !== undefined).join(" ・ ")
}
