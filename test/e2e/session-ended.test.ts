import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 会話が終わったあとの入力欄（帯に終了の旨と「新しく始める」の口が出て送れず、口を押すと起こし直されて帯が消え、送れるようになる）
// 場面: `ended-ready`（依頼を送ると、次の場面 `session-ended` が `session-ended` を流す）
// 残す理由: 往復（起こし直し）

const ELAPSED_MS = 60_000

test.describe("会話が終わったあとの入力欄", () => {
  test("送るボタンが無効になり、口を押すと起こし直されて帯が消え、送るボタンが戻る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-ended-restart",
      scene: "ended-ready",
      viewport: "wide",
      domRoots: ["main", "dispatch"],
    })

    const textArea = room.page.locator("textarea")
    await textArea.fill("終わる会話への依頼（架空の依頼）")
    await textArea.press("Meta+Enter")
    await room.waitForEvent("session-ended")
    const restart = room.page.getByRole("button", { name: "新しく始める" })
    await restart.waitFor()
    expect(await room.page.locator('button[type="submit"]').isDisabled()).toBe(true)
    await restart.click()

    await restart.waitFor({ state: "detached" })
    await textArea.fill("起こし直した会話への依頼（架空の依頼）")
    await expect.poll(() => room.page.locator('button[type="submit"]').isDisabled()).toBe(false)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })
})
