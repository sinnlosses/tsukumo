import type { Locator, Page } from "playwright-core"

import { EVENT_TIMEOUT_MS } from "./message-record.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: セッションのサイドバーでの切り替え（2件目の行を押すと会話の画面が2件目に替わり、1件目のやり取りが残らない。1件目へ戻すと1件目のやり取りだけが出る）
//       と、選んでいない件の許可に行の中で答えること（1件目を描いたまま2件目が進み、タブの題の件数が消える）
//       と、⋯ の「閉じる」（描いている件を閉じると残りの件に替わり、答え待ちの件は確認を挟み、最後の1件を閉じると知らせだけが残る）
//       と、tsukumo の終了（Ctrl-C で終わらせても、やり取りと下書きが残って切断の帯が出る）
//       と、触れる端末の引き出し（⋯ の押す範囲が見た目より広がっても、一覧が横にスクロールしない）
// 場面: 1件目 `turn-interrupted`、2件目 `work-strip-ask`（許可の答え待ち）。引き出しは1件目だけ。
//   期待値は撮らず、見えている字と選ばれた行、一覧の幅で判定する
// 残す理由: 流れ・往復（番号ごとの購読と前の件のメモリの破棄、番号を宛先にした答えと終了、終わるサーバとの切断）・実寸（引き出しの一覧の幅）

const FIRST_REQUEST = "並べ替えの保存を足したい（架空の依頼）"
const SECOND_REQUEST = "一時のディレクトリを片付けたい（架空の依頼）"

function rowOf(page: Page, slot: number): Locator {
  return page
    .getByRole("complementary", { name: "セッション" })
    .getByRole("listitem")
    .nth(slot - 1)
}

/** 行いっぱいに敷いた押せる面。 */
function surfaceOf(row: Locator): Locator {
  return row.getByRole("button").first()
}

async function pressClose(page: Page, row: Locator): Promise<void> {
  await row.hover()
  await row.getByRole("button", { name: /の操作$/u }).click()
  await page.getByRole("menuitem", { name: "閉じる" }).click()
}

test.describe("セッションのサイドバー", () => {
  test("行を押すと会話の画面がその件に替わり、前の件のやり取りが残らない", async ({ run }) => {
    const { page } = await run.open({
      scenario: "session-sidebar-switch",
      scene: "turn-interrupted",
      laterScenes: ["work-strip-ask"],
      showsSessionSidebar: true,
      viewport: "ultrawide",
      domRoots: [],
    })
    const first = page.getByText(FIRST_REQUEST)
    const second = page.getByText(SECOND_REQUEST)
    await first.first().waitFor()
    await expect(second).toHaveCount(0)
    await expect(surfaceOf(rowOf(page, 1))).toHaveAttribute("aria-pressed", "true")

    await surfaceOf(rowOf(page, 2)).click()
    await second.first().waitFor()
    await expect(first).toHaveCount(0)
    await expect(surfaceOf(rowOf(page, 2))).toHaveAttribute("aria-pressed", "true")
    await expect(surfaceOf(rowOf(page, 1))).toHaveAttribute("aria-pressed", "false")

    await surfaceOf(rowOf(page, 1)).click()
    await first.first().waitFor()
    await expect(second).toHaveCount(0)
  })

  test("選んでいない件の許可に行の中で答えると、選択が替わらずにその件が進む", async ({ run }) => {
    const { page } = await run.open({
      scenario: "session-sidebar-answer",
      scene: "turn-interrupted",
      laterScenes: ["work-strip-ask"],
      showsSessionSidebar: true,
      viewport: "ultrawide",
      domRoots: [],
    })
    const second = rowOf(page, 2)
    await expect(second).toContainText("答え待ち")
    await expect(page).toHaveTitle(/^\? 1 · /u)

    await second.getByRole("button", { name: "許可", exact: true }).click()

    await expect(second).toContainText("作業中")
    await expect(second.getByRole("button", { name: "許可", exact: true })).toHaveCount(0)
    await expect(page).not.toHaveTitle(/^\?/u)
    await expect(surfaceOf(rowOf(page, 1))).toHaveAttribute("aria-pressed", "true")
    await expect(page.getByText(FIRST_REQUEST).first()).toBeVisible()
  })

  test("描いている件を閉じると残りの件に替わり、最後の1件を閉じると知らせだけが残る", async ({
    run,
  }) => {
    const { page } = await run.open({
      scenario: "session-sidebar-close",
      scene: "turn-interrupted",
      laterScenes: ["work-strip-ask"],
      showsSessionSidebar: true,
      viewport: "ultrawide",
      domRoots: [],
    })
    const rows = page.getByRole("complementary", { name: "セッション" }).getByRole("listitem")
    await page.getByText(FIRST_REQUEST).first().waitFor()

    await pressClose(page, rowOf(page, 1))
    await page.getByText(SECOND_REQUEST).first().waitFor()
    await expect(rows).toHaveCount(1)
    await expect(page.getByText(FIRST_REQUEST)).toHaveCount(0)

    await pressClose(page, rowOf(page, 1))
    await page
      .getByRole("dialog", { name: "セッション 2 を閉じる" })
      .getByRole("button", { name: "閉じる" })
      .click()
    await page.getByText("開いているセッションはありません。").waitFor()
    await expect(rows).toHaveCount(0)
  })

  test("tsukumo を Ctrl-C で終わらせても、やり取りと下書きが残り、切断の帯が出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-sidebar-quit",
      scene: "turn-interrupted",
      laterScenes: ["work-strip-ask"],
      showsSessionSidebar: true,
      viewport: "ultrawide",
      domRoots: [],
    })
    const { page } = room
    const draft = page.getByRole("textbox").first()
    await page.getByText(FIRST_REQUEST).first().waitFor()
    await draft.fill("終了の前に書いた下書き")

    room.signalServer("SIGINT")

    await page
      .getByRole("status")
      .filter({ hasText: "サーバとつながっていません" })
      .waitFor({ timeout: EVENT_TIMEOUT_MS })
    await expect(page.getByText(FIRST_REQUEST).first()).toBeVisible()
    await expect(draft).toHaveValue("終了の前に書いた下書き")
    await expect(rowOf(page, 2)).toContainText("答え待ち")
  })

  test("触れる端末の引き出しで、⋯ の押す範囲が見た目より広がっても、一覧が横にスクロールしない", async ({
    run,
  }) => {
    const { page } = await run.open({
      scenario: "session-sidebar-touch-drawer",
      scene: "turn-interrupted",
      viewport: "phone",
      touch: true,
      domRoots: [],
    })
    await page.getByRole("button", { name: /^セッションの一覧を開く/u }).click()
    const drawer = page.getByRole("dialog", { name: "セッション" })
    const menu = drawer.locator('[class*="sidebar-body"]').getByRole("button", { name: /の操作$/u })
    await expect
      .poll(() =>
        menu.evaluate((button) => {
          const { right, top, height } = button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(right + 8, top + height / 2))
        }),
      )
      .toBe(true)

    const overflow = await drawer
      .locator('[class*="sidebar-body"]')
      .evaluate((body) => body.scrollWidth - body.clientWidth)
    expect(overflow).toBe(0)
  })
})
