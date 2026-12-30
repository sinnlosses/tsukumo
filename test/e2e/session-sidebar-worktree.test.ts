import { existsSync, rmSync } from "node:fs"
import { basename } from "node:path"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { git, initGitRepository } from "../fixture/git-repository.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["session-sidebar"] as const satisfies readonly E2eRegion[]

// 流れ: セッションのサイドバーから作業ツリーを作って消す（「作業ツリーを追加」で依存なしの作業ツリーを作ると、
//       そこで始めたセッションの行がリポジトリの群に加わって選ばれ、⋯ から作業ツリーを削除すると、行と作業ツリーが消える）
//       と、開いていないプロジェクトを加えてセッションを始める（頭のフォルダのボタンからパスを入れると群が増え、
//       フォーカスの移った「始める」で、その本体のセッションの行が加わって選ばれる）
//       と、触れる画面の見出しの「＋」（図柄の中心を押すと、隣のボタンでなくセッションを追加するメニューが開く）
// 場面: 1件目 `turn-interrupted`。cwd を一時のリポジトリにする。期待値は撮らず、行の並びと選ばれた行、作業ツリーの有無、開いたメニューで判定する
// 残す理由: 往復（本物の `git worktree` での作成と削除、プロジェクトの保存、作ったあとのセッションの追加、削除の前のセッションの終了）・実寸（見えない押す範囲の重なり）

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
    const addLabel = `${basename(room.cwd)}に作業ツリーを追加`
    const adding = page.getByRole("dialog", { name: addLabel })
    const create = adding.getByRole("button", { name: "追加する" })
    const open = sidebar.getByRole("button", { name: addLabel })
    // cwd はセッションを始めたあとで git にしたので、プロジェクトの群は30秒おきの読み直しで出る。
    await room.revealAfterResponse(open, {
      response: "worktree/list",
      baseline: { kind: "after-act", act: () => page.clock.runFor(30_000) },
    })
    await room.revealAfterResponse(adding.getByRole("textbox", { name: "ブランチ名" }), {
      response: "worktree/creationChoices",
      baseline: { kind: "after-act", act: () => open.click() },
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

// Astryx は広がった範囲へのタップを指の下の図柄へ回すので、タップの結果だけでは重なりを検出できない。当たり先も見る。
test("触れる画面で見出しの「＋」の中心を押すと、セッションを追加するメニューが開く", async ({
  run,
}) => {
  const room = await run.open({
    scenario: "session-sidebar-group-touch",
    scene: "turn-interrupted",
    showsSessionSidebar: true,
    viewport: "phone",
    touch: true,
    domRoots: [],
  })
  const { page } = room
  await initGitRepository(room.cwd)
  await git(room.cwd, "commit", "--quiet", "--allow-empty", "-m", "init")

  await page.getByRole("button", { name: /^セッションの一覧を開く/u }).click()
  const add = page.getByRole("button", { name: `${basename(room.cwd)}にセッションを追加` })
  // cwd はセッションを始めたあとで git にしたので、プロジェクトの群は30秒おきの読み直しで出る。
  await room.revealAfterResponse(add, {
    response: "worktree/list",
    baseline: { kind: "after-act", act: () => page.clock.runFor(30_000) },
  })
  const box = await add.boundingBox()
  expect(box).not.toBeNull()
  const center = {
    x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
    y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
  }
  expect(
    await add.evaluate(
      (element, point) => element.contains(document.elementFromPoint(point.x, point.y)),
      center,
    ),
  ).toBe(true)
  await page.touchscreen.tap(center.x, center.y)

  // 狭い画面のメニューは下の板で出て、行は menuitem でなく button。
  const menu = page.getByRole("dialog", { name: `${basename(room.cwd)}にセッションを追加` })
  await expect(menu.getByRole("button", { name: /^本体/u })).toBeVisible()
})

test("開いていないプロジェクトを加えると、本体でセッションを始められる", async ({ run }) => {
  const room = await run.open({
    scenario: "session-sidebar-worktree",
    scene: "turn-interrupted",
    showsSessionSidebar: true,
    viewport: "ultrawide",
    domRoots: [],
  })
  const { page } = room
  await initGitRepository(room.cwd)
  const project = `${room.cwd}-project`

  try {
    await initGitRepository(project)
    await git(project, "commit", "--quiet", "--allow-empty", "-m", "init")
    const sidebar = page.getByRole("complementary", { name: "セッション" })
    const group = sidebar.getByRole("region", { name: basename(project) })
    const start = group.getByRole("button", { name: "本体でセッションを始める" })

    await sidebar.getByRole("button", { name: "プロジェクトを開く" }).click()
    await page
      .getByRole("dialog", { name: "プロジェクトを開く" })
      .getByRole("textbox", { name: "場所" })
      .fill(project)
    await room.revealAfterResponse(start, {
      response: "worktree/list",
      baseline: { kind: "after-act", act: () => page.keyboard.press("Enter") },
    })
    await expect(start).toBeFocused()

    const added = group.getByRole("listitem").getByRole("button").first()
    await room.revealAfterResponse(added, {
      response: "worktree/list",
      baseline: { kind: "after-act", act: () => page.keyboard.press("Enter") },
    })
    await expect(added).toHaveAttribute("aria-pressed", "true")
    await expect(start).toHaveCount(0)
  } finally {
    rmSync(project, { recursive: true, force: true })
  }
})
