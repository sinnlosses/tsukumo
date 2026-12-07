import type { Locator, Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, type ScenarioRun, test, VIEWPORTS } from "./room-fixture.ts"
import {
  BLOCKED_TASK_ID,
  READY_TASK_ID,
  writeWelcomeTasks,
  writeWelcomeTasksForThreeCards,
} from "./task-room.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 始め方の一覧（おすすめのカードと「ほかの始め方」・「始める」の確認から依頼が送られる・
//   広いビューポートと 1024px のビューポートで横にあふれない・理由の無い札を含む3枚が 390x844 で縦にはみ出さない）
// 場面: `welcome-recommendation`（札の理由）・`welcome-unreasoned-cards`（続きの要約は `sessionDigests`。
//   タスクは cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を置く足場）
// 残す理由: 流れ（4.6）。実寸
//
// 要約は手続き（`/rpc`）の応答で届くので、その応答を待ってから、描かれるまで凍らせた時計を進める。

const ELAPSED_MS = 60_000

const RESUME_CARD = "架空の成果の画面に振り返りの口を置きたい"
const READY_CARD = new RegExp(`${READY_TASK_ID} を始める`)

async function openWelcomeRoom(
  run: ScenarioRun,
  scenario: string,
  viewport: "wide" | "medium" | "phone",
  setup: { scene: string; writeTasks: typeof writeWelcomeTasks } = {
    scene: "welcome-recommendation",
    writeTasks: writeWelcomeTasks,
  },
) {
  const room = await run.open({
    scenario,
    scene: setup.scene,
    viewport,
    domRoots: ["main"],
  })
  await setup.writeTasks(room)
  await room.waitForEvent("sessions-changed")
  const resume = mainView(room.page).getByRole("button", { name: new RegExp(RESUME_CARD) })
  await room.revealAfterResponse(resume, {
    response: "sessionDigest",
    baseline: { kind: "all" },
  })
  return room
}

function mainView(page: Page): Locator {
  return page.locator('[data-region="main"]')
}

function welcome(page: Page): Locator {
  return page.locator('[data-main-view-content="welcome"]')
}

function draft(page: Page): Promise<string> {
  return page.locator("textarea").inputValue()
}

test.describe("始め方の一覧", () => {
  test("理由つきのおすすめのカードと「ほかの始め方」が並び、広いビューポートでも中くらいのビューポートでも横にあふれない", async ({
    run,
  }) => {
    const room = await openWelcomeRoom(run, "welcome-doors", "wide")
    const page = room.page
    await mainView(page).getByRole("button", { name: READY_CARD }).waitFor()
    expect(
      await mainView(page)
        .getByRole("button", { name: new RegExp(BLOCKED_TASK_ID) })
        .count(),
    ).toBe(0)
    expect(await welcome(page).locator("ul > li").count()).toBe(2)
    expect(await welcome(page).getByText("いちばんのおすすめ").count()).toBe(1)
    for (const name of ["自分で書く", "タスクの一覧から選ぶ", "前のやり取りを見る"]) {
      expect(await mainView(page).getByRole("button", { name }).count()).toBe(1)
    }
    const overflow = await mainView(page).evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await room.settleAndMatchPicked(ELAPSED_MS)

    await room.resize(VIEWPORTS.medium)
    await mainView(page).getByRole("button", { name: READY_CARD }).waitFor()
    const mediumOverflow = await mainView(page).evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(mediumOverflow).toBeLessThanOrEqual(0)
  })

  test("390x844 で理由の無い札を含む3枚が並んでも、メインビューは縦にはみ出さない", async ({
    run,
  }) => {
    const room = await openWelcomeRoom(run, "welcome-unreasoned-cards", "phone", {
      scene: "welcome-unreasoned-cards",
      writeTasks: writeWelcomeTasksForThreeCards,
    })
    const page = room.page
    await mainView(page).getByRole("button", { name: READY_CARD }).waitFor()
    expect(await welcome(page).locator("ul > li").count()).toBe(3)
    expect(await welcome(page).getByText("架空のつながり").count()).toBe(1)
    const overflow = await mainView(page).evaluate((el) => el.scrollHeight - el.clientHeight)
    expect(overflow).toBe(0)
  })

  test("「始める」で開く確認の「頼む」を押すと、入力欄を経由せず依頼が送られ、下書きは残る", async ({
    run,
  }) => {
    const room = await openWelcomeRoom(run, "welcome-start-button", "wide")
    await room.page.locator("textarea").fill("打ちかけの架空の依頼")
    await mainView(room.page).getByRole("button", { name: READY_CARD }).click()
    await room.page
      .getByRole("dialog", { name: "タスクの実行" })
      .getByRole("button", { name: "頼む" })
      .click()
    await room.waitForEvent("request")
    expect(await draft(room.page)).toBe("打ちかけの架空の依頼")
  })
})
