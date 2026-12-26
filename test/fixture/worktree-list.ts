import type { WorktreeRepository } from "../../src/shared/worktree/worktree-list.ts"

/** 本体のチェックアウトだけがある架空のリポジトリ。欄は `overrides` で替える。 */
export function fakeWorktreeRepository(
  overrides: Partial<WorktreeRepository> = {},
): WorktreeRepository {
  return {
    name: "本体",
    path: "/架空/本体",
    worktrees: [{ path: "/架空/本体", branch: "main", removable: false }],
    lanesReadable: true,
    creations: [],
    ...overrides,
  }
}
