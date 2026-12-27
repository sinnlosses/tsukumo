import type { Locator } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"
import {
  openTaskListRoom,
  openTaskListRoomWithDraft,
  openTaskListRoomWithDrafts,
  openTaskListRoomWithLongDependency,
} from "./task-room.ts"

export const WATCHED_REGIONS = ["sidebar", "task-board"] as const satisfies readonly E2eRegion[]

// 流れ: タスクの一覧（並ぶ・サイドシートが画面の内に開いて幅に収まる・サイドシートから頼む・ドラフトを計画に頼む・ドラフトを仕分ける）
// 場面: 名指し無し（`opening` のみ）。ブラウザが繋がったあと、cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を `bd list --json` の形で置く足場
//   （疑似セッションの見張りは `bd` を起こさずにこのファイルを約 200 ms ごとに読み、ファイルがあれば `.beads` があるものとして扱う。`readFakeBeadsIssues`）。
//   並ぶ一覧の写しは `task-list-run-executed` の最後の写しが持つ。ドラフトを計画に頼む場面は `task-list-draft-plan`
// 残す理由: 流れ（4.7）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

/** 進行の帯の高さ（広い幅）。`conversation-layout.module.css` の `--layout-sheet-strip-height`。 */
const STRIP_HEIGHT = 40

test.describe("タスクの一覧", () => {
  test("サイドシートの「<名前>に頼む」から確認の「頼む」を押すと既定の文面で依頼が送られて確認とサイドシートが閉じる", async ({
    run,
  }) => {
    const room = await openTaskListRoom(run, "task-list-run-executed", [
      "task-section",
      "task-run-confirm",
    ])
    await taskRow(room, "T-001").click()
    await sheetOf(room)
      .getByRole("button", { name: /に頼む$/ })
      .click()
    await room.page.getByRole("dialog", { name: "タスクの実行" }).waitFor()
    await room.page.getByRole("button", { name: "頼む", exact: true }).click()
    await room.waitForEvent("request")
    await room.waitForEvent("turn-finished")
    expect(await room.page.getByRole("dialog", { name: "タスクの実行" }).count()).toBe(0)
    expect(await sheetOf(room).count()).toBe(0)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  for (const size of [
    { width: 1400, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`${String(size.width)}x${String(size.height)} で行を押すとサイドシートが画面の内に開き、進行の帯と入力欄に重ならない`, async ({
      run,
    }) => {
      const room = await openTaskListRoom(run, `task-list-sheet-visible-${String(size.width)}`, [
        "task-section",
      ])
      await room.page.setViewportSize(size)
      await taskRow(room, "T-001").click()
      const sheet = room.page.getByRole("complementary", { name: "架空のタスク（未着手）" })
      await sheet.waitFor()
      const box = await boxOf(sheet)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(size.width)
      expect(box.y + box.height).toBeLessThanOrEqual(size.height)

      const main = await boxOf(room.page.locator('[data-region="main"]'))
      const dispatch = await boxOf(room.page.locator('[data-region="dispatch"]'))
      const sidebar = await boxOf(room.page.locator('[data-region="sidebar"]'))
      // 進行の帯はメインビューの上端に貼り付く高さ 40px の帯。帯の無い場面でも、その分は空けておく。
      expect(box.y).toBeGreaterThanOrEqual(main.y + STRIP_HEIGHT)
      expect(box.y + box.height).toBeLessThanOrEqual(dispatch.y)
      expect(box.x + box.width).toBeLessThanOrEqual(sidebar.x)
    })
  }

  test("つながりの札の題が長くても、サイドシートの中身と操作の帯はサイドシートの幅に収まる", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithLongDependency(run, "task-list-sheet-long-dependency", [
      "task-section",
    ])
    await taskRow(room, "T-001").click()
    const sheet = sheetOf(room)
    await sheet.waitFor()
    const box = await boxOf(sheet)
    for (const part of [sheet.locator("section"), sheet.getByRole("button", { name: /に頼む$/ })]) {
      const partBox = await boxOf(part)
      expect(partBox.x + partBox.width).toBeLessThanOrEqual(box.x + box.width)
    }
  })

  test("サイドシートはメインビューを押すと閉じ、入力欄を押しても開いたまま", async ({ run }) => {
    const room = await openTaskListRoom(run, "task-list-sheet-outside-click", ["task-section"])
    await taskRow(room, "T-001").click()
    await sheetOf(room).waitFor()
    await room.page.locator('[data-region="dispatch"] textarea').click()
    expect(await sheetOf(room).count()).toBe(1)
    await room.page.locator('[data-region="main"]').click({ position: { x: 8, y: 8 } })
    await sheetOf(room).waitFor({ state: "detached" })
  })

  test("段「ドラフト」の行のサイドシートの「計画する」から確認の「頼む」を押すと計画の文面で依頼が送られる", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithDraft(run, "task-list-draft-plan", [
      "task-section",
      "task-run-confirm",
    ])
    await taskRow(room, "T-003").click()
    await room.page.getByRole("button", { name: "計画する", exact: true }).click()
    await room.page.getByRole("dialog", { name: "タスクの実行" }).waitFor()
    await room.page.getByRole("button", { name: "頼む", exact: true }).click()
    await room.waitForEvent("request")
    await room.waitForEvent("turn-finished")
    expect(await room.page.getByRole("dialog", { name: "タスクの実行" }).count()).toBe(0)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  test("段「ドラフト」の「仕分ける」でサイドシートに分類の場面が開き、計画を選んで頼むと仕分けの文面で依頼が送られる", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithDrafts(run, "task-list-draft-sort", [
      "task-section",
      "task-run-confirm",
    ])
    await room.page.getByRole("button", { name: "仕分ける", exact: true }).click()
    const sheet = room.page.getByRole("complementary", { name: /ドラフトを仕分ける/ })
    await sheet.waitFor()
    // 受付から来た札は、依頼の文を別の手続きで読んで出す。
    // 時計を止めているので、応答を画面へ配るぶんを進めながら待つ。
    await expect
      .poll(async () => {
        await room.page.clock.runFor(50)
        return sheet.textContent()
      })
      .toContain("「架空の受付の依頼」")
    await sheet
      .getByRole("radiogroup", { name: "T-003 の仕分け" })
      .getByRole("radio", { name: "計画" })
      .click()
    await sheet.getByRole("button", { name: "計画 1 を頼む" }).click()
    const confirm = room.page.getByRole("dialog", { name: "タスクの実行" })
    await confirm.waitFor()
    await confirm.getByRole("button", { name: "仕分ける", exact: true }).click()
    await room.waitForEvent("request")
    await room.waitForEvent("turn-finished")
    expect(await confirm.count()).toBe(0)
    expect(await sheet.count()).toBe(0)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })
})

/** 区画の行のボタン。名前は ID と題をつないだものになるので、DOM の id で当てる。 */
function taskRow(room: ScenarioRoom, id: string): Locator {
  return room.page.locator(`#task-row-${id}`)
}

/** サイドシート。サイドバーも `<aside>` なので、DOM の id で当てる。 */
function sheetOf(room: ScenarioRoom): Locator {
  return room.page.locator("#task-sheet")
}

async function boxOf(locator: Locator): Promise<{
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}> {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error("矩形が取れない（描かれていない）")
  }
  return box
}
