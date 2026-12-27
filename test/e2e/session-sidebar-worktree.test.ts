import { existsSync, rmSync } from "node:fs"
import { basename } from "node:path"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { git, initGitRepository } from "../fixture/git-repository.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["session-sidebar"] as const satisfies readonly E2eRegion[]

// 流れ: セッションのサイドバーから作業ツリーを作って消す（「＋ セッション」で依存なしの作業ツリーを作ると、
//       そこで始めたセッションの行がリポジトリの群に加わって選ばれ、⋯ から作業ツリーを削除すると、行と作業ツリーが消える）
// 場面: 1件目 `turn-interrupted`。cwd を一時のリポジトリにする。期待値は撮らず、行の並びと選ばれた行、作業ツリーの有無で判定する
// 残す理由: 往復（本物の `git worktree` での作成と削除、作ったあとのセッションの追加、削除の前のセッションの終了）

test("作業ツリーを作ってセッションを始め、その作業ツリーを削除すると行が消える", async ({
  run,
}) => {
  const room = await run.open({
    scenario: "session-sidebar-worktree",
    scene: "turn-interrupted",
    showsSessionSidebar: true,
    viewport: "ultrawide",
    domRoots: [],
  })
  const { page } = room
  await initGitRepository(room.cwd)
  await git(room.cwd, "commit", "--quiet", "--allow-empty", "-m", "init")
  const worktree = `${room.cwd}-2`

  try {
    const sidebar = page.getByRole("complementary", { name: "セッション" })
    const added = sidebar
      .getByRole("region", { name: basename(room.cwd) })
      .getByRole("listitem")
      .filter({ hasText: basename(worktree) })
    const adding = page.getByRole("dialog", { name: "セッションを追加" })
    const create = adding.getByRole("button", { name: "作業ツリーを作ってセッションを始める" })
    await room.revealAfterResponse(adding.getByRole("textbox", { name: "ブランチ名" }), {
      response: "worktree/creationChoices",
      baseline: {
        kind: "after-act",
        act: () => sidebar.getByRole("button", { name: "セッションを追加", exact: true }).click(),
      },
    })
    await room.revealAfterResponse(added.getByRole("button", { name: /の操作$/u }), {
      response: "worktree/create",
      baseline: { kind: "after-act", act: () => create.click() },
    })
    await expect(added.getByRole("button").first()).toHaveAttribute("aria-pressed", "true")
    expect(existsSync(worktree)).toBe(true)
    // 検査と削除のあいだに状態が作業中から完了へ変わると、サーバは削除を断る。場面の最後の状態を待ってから検査を開く。
    await expect(added).toContainText("完了")

    await added.hover()
    await added.getByRole("button", { name: /の操作$/u }).click()
    const removing = page.getByRole("dialog", { name: `作業ツリー ${basename(worktree)} を削除` })
    const remove = removing.getByRole("button", { name: "セッションを閉じて削除" })
    await room.revealAfterResponse(remove, {
      response: "worktree/inspect",
      baseline: {
        kind: "after-act",
        act: () =>
          page.getByRole("menuitem", { name: "セッションを閉じて作業ツリーを削除…" }).click(),
      },
    })
    await remove.click()

    await expect(added).toHaveCount(0)
    await expect(removing).toHaveCount(0)
    await expect(sidebar.getByRole("listitem")).toHaveCount(1)
    expect(existsSync(worktree)).toBe(false)
  } finally {
    rmSync(worktree, { recursive: true, force: true })
  }
})
