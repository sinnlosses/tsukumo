import type { Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"
import { READY_TASK_ID, writeWelcomeTasks } from "./task-room.ts"

export const WATCHED_REGIONS = ["character"] as const satisfies readonly E2eRegion[]

// 流れ: 機械の出来事 → 狭い画面の吹き出しの反応
//   （送った間は出さず `speak` の声だけが出て畳むと離れる・締めのセリフが残る・迎えの挨拶が吹き出しに1件だけで流れに出ない）
// 場面: `reaction-accepted`（セリフのあと3秒あけて本文を流す）・`waiting-idle`（締めのセリフで閉じるやり取りとして使う）・
//   `welcome-greeting`（`opening` のセリフを `conversation-cleared` で消してから挨拶を流す。
//   cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を置いてカードを後から決め、送ると次の場面 `welcome-greeting-cleared` が `/clear` と挨拶の書き直しを流す）
// 残す理由: 流れ（4.3）・往復（`recordWelcomeGreeting` がサーバで記録に登録されて吹き出しに戻る）
//
// 広い画面のキャラビューは吹き出しを持たない（声の1件は入力欄の上の帯に出る）ので、反応は狭い画面の吹き出しで確かめる。
// 狭い画面の吹き出しは声の1件の席で、そこに出したセリフは流れの行に重ねて出さない。

/** 狭い画面の立ち絵の横の吹き出し（声の1件）。 */
const PHONE_BUBBLE = '[class*="phone-balloon-bubble"]'

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("機械の出来事 → キャラビューの反応", () => {
  test("送った直後は吹き出しを出さず、speak のセリフは吹き出しにだけ出て、作業の経過に畳まれると吹き出しを離れる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "character-reaction-replaced",
      scene: "reaction-accepted",
      viewport: "narrow",
      domRoots: ["character"],
    })
    const bubble = room.page.locator('[data-region="character"]').locator(PHONE_BUBBLE)
    const main = room.page.locator('[data-region="main"]')

    await room.waitForEvent("request")
    await main.getByText("反応を見るために頼む（架空の依頼）").waitFor()
    await expect(bubble).toHaveCount(0)

    await room.waitForEvent("speech")
    await expectOnlyInBubble(room.page, "見てきたよ。架空のセリフ。")

    await room.waitForEvent("turn-finished")
    await expect(bubble).toHaveCount(0)
    await expect(main.getByRole("group").filter({ hasText: /セリフ\s*1\s*件/u })).toHaveCount(1)
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("閉じたやり取りの締めのセリフは吹き出しに残り、流れには重ねて出さない", async ({ run }) => {
    const room = await run.open({
      scenario: "character-reaction-closing",
      scene: "waiting-idle",
      viewport: "narrow",
      domRoots: ["character"],
    })

    await room.waitForEvent("turn-finished")
    await expectOnlyInBubble(room.page, "書けたよ。架空の締め。")
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("表示した迎えの挨拶がサーバへ渡り、札が後から決まっても `/clear` のあとも、吹き出しに記録の時刻つきで1件だけ出て流れには出ない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "character-reaction-welcome-greeting",
      scene: "welcome-greeting",
      viewport: "narrow",
      domRoots: ["character"],
    })

    await room.waitForEvent("welcome-greeting-shown")
    await expectRecordedGreeting(room.page, "架空の挨拶。")

    await writeWelcomeTasks(room)
    await room.waitForEvent("welcome-greeting-shown", 2)
    await expectRecordedGreeting(room.page, `架空の挨拶、${READY_TASK_ID} からどう？`)

    const textArea = room.page.locator("textarea")
    await textArea.fill("会話を消して始め直す（架空の依頼）")
    await textArea.press("Meta+Enter")
    await textArea.blur()
    await room.waitForEvent("welcome-greeting-shown", 3)
    await expectRecordedGreeting(room.page, `架空の書き直した挨拶、${READY_TASK_ID} はどう？`)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })
})

/** 吹き出しの文が `text` で、メインビューの流れには同じ文が出ていない。 */
async function expectOnlyInBubble(page: Page, text: string): Promise<void> {
  await expect(page.locator('[data-region="character"]').locator(PHONE_BUBBLE)).toHaveText(text)
  await expect(page.locator('[data-region="main"]').getByText(text)).toHaveCount(0)
}

/**
 * 迎えの挨拶 `text` が吹き出しにだけ出て、記録の時刻が添う。
 * 時刻はサーバが登録した記録からしか付かず、登録した記録が2件あれば流れに1件残るので、記録がちょうど1件だと分かる。
 */
async function expectRecordedGreeting(page: Page, text: string): Promise<void> {
  await expectOnlyInBubble(page, text)
  await expect(page.locator('[data-region="character"]').locator("time[datetime]")).toHaveCount(1)
}
