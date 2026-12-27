import type { Locator, Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expectReadable } from "./readability-scan.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"
import { advanceClockUntilVisible } from "./scenario-wait.ts"
import { LONG_TOOL_OCCURRENCE, nowStatementOf, phaseStates, stripOf } from "./work-strip-probe.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 進み具合のプログレスバー（作業中の書き換わり・スクロールしても動かない・「手順」で全体の詳細が重なって出て外を押すと閉じる・
//   1000x800 でもいまの手順の一文が切れない・バックグラウンドに替わっても区間の並びが動かない・
//   1024 でお伺いと長いレポートの末尾を覆わない・作業内容が長くても帯からはみ出さない・レーンが2つの進行を追う・
//   新しい依頼のあとも前の依頼のレーンを区分の見出しの下に残す）
// 場面: `work-strip-running`（1つ目の手順のあとと、4つ目の長い Bash が走り出した直後）・`work-strip-long-target`（件名の長いコミット）・
//   `work-strip-background`（作業中からバックグラウンドで作業中に替わる）・`work-strip-ask`・`work-strip-question`（どちらも 1024x768）・
//   `work-strip-long-report-quick`（末尾までスクロールする）・`work-strip-lanes`（レーン2つ。あとに始めたレーンの手順の6秒後に先のレーンの手順が始まり、続けてあとのレーンが止まる）・
//   `work-strip-lanes-carried`（動いている2本とマージ待ち1本のレーンのあいだに新しい依頼が届く）。
//   覆わないことは `document.elementFromPoint` で確かめる
// 残す理由: 流れ（4.1）。実寸（当たり判定）
//
// 場面 `work-strip-running` は1つ目の手順のあと間を空け、4つ目の手順（長い Bash）が十数秒走るので、そこで撮る。
// `work-strip-ask`・`work-strip-question` は答え待ちが届いたまま 20 秒止まる。
// `work-strip-long-report-quick` は `turn-finished` まで流す。

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("進み具合のプログレスバー", () => {
  test("フェーズが進む・ツールが走るたびに書き換わり、本文をスクロールしても動かない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-running",
      scene: "work-strip-running",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    const strip = stripOf(room.page)

    await expect.poll(() => strip.getAttribute("data-work-strip")).toBe("working")
    await expect
      .poll(() => phaseStates(strip))
      .toEqual(["current", "upcoming", "upcoming", "upcoming"])
    await expect.poll(() => strip.textContent()).toContain("今の形を調べる")
    await expect.poll(() => nowStatementText(room.page)).toContain("src/metric.ts")
    expect(await nowStatementText(room.page)).not.toContain("/架空/tsukumo")

    await room.waitForEvent("tool-started", LONG_TOOL_OCCURRENCE)
    await expect.poll(() => phaseStates(strip)).toEqual(["done", "current", "upcoming", "upcoming"])
    await expect.poll(() => strip.textContent()).toContain("集計の関数とスクリプト")
    await expect
      .poll(() => nowStatementText(room.page))
      .toMatch(/pnpm exec vitest run\s*test\/metric/u)

    const topBefore = await topOf(strip)
    await scrollMainToBottom(room.page)
    expect(await topOf(strip)).toBe(topBefore)

    await room.settleAndMatchPicked(ELAPSED_MS)

    await room.page.getByRole("button", { name: /手順/ }).waitFor()
    await expectReadable(room.page)
  })

  test("「手順」を押すと全体の詳細が帯の左右の端にそろって重なり、流れの頭の位置と帯の高さは動かず、外を押すと閉じる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-running",
      scene: "work-strip-running",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    const strip = stripOf(room.page)
    await room.waitForEvent("tool-started", LONG_TOOL_OCCURRENCE)
    const flowHead = room.page.locator('[data-region="main"] [class*="request-block"]').first()
    const stripBefore = await boxOf(strip)
    const flowTopBefore = (await boxOf(flowHead)).top

    await strip.getByRole("button", { name: "手順", exact: true }).click()

    // 面を描く場所は Astryx の層が決めるので、帯の中ではなくページから引く。位置は開いて測ってから決まるので、そろうまで待つ。
    const list = room.page.getByRole("region", { name: "依頼の手順" })
    await expect(list).toBeVisible()
    const stripBox = await boxOf(strip)
    await expect
      .poll(async () => {
        const listBox = await boxOf(list)
        return {
          below: listBox.top > stripBox.bottom,
          left: Math.abs(listBox.left - stripBox.left) <= 1,
          right: Math.abs(listBox.right - stripBox.right) <= 1,
        }
      })
      .toEqual({ below: true, left: true, right: true })
    expect(stripBox.height).toBe(stripBefore.height)
    expect((await boxOf(flowHead)).top).toBe(flowTopBefore)

    await room.page.mouse.click(stripBox.left + stripBox.width / 2, stripBox.bottom + 400)
    await expect(list).toHaveCount(0)
  })

  test("1000x800 でも、いまの手順の一文はつなぎ・動詞・秒が右端で切れない", async ({ run }) => {
    const room = await run.open({
      scenario: "work-strip-running",
      scene: "work-strip-running",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    await room.waitForEvent("tool-started", LONG_TOOL_OCCURRENCE)
    await expect
      .poll(() => nowStatementText(room.page))
      .toMatch(/pnpm exec vitest run\s*test\/metric/u)
    await room.resize({ width: 1000, height: 800 })

    await expect.poll(() => clippedTextOf(nowStatementOf(room.page))).toEqual([])
  })

  test("作業内容の最後の語が長いコミットの件名でも、フェーズ名は縮まず、経過と手順のボタンが帯の中に残る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-long-target",
      scene: "work-strip-long-target",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    await room.waitForEvent("tool-started")
    const strip = stripOf(room.page)
    await expect.poll(() => nowStatementText(room.page)).toMatch(/立ち絵を押したとき/u)

    const head = strip.getByText("検証して main へ送る", { exact: true })
    await expect
      .poll(() => head.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
    const stripRight = (await boxOf(strip)).right
    const toggle = strip.getByRole("button", { name: /手順/u })
    await expect.poll(async () => (await boxOf(toggle)).right <= stripRight).toBe(true)
  })

  test("状態が作業中からバックグラウンドで作業中に替わっても、下線の区間の並びの左端は動かず、今の区間の線は伸び続ける", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-background",
      scene: "work-strip-background",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    const strip = stripOf(room.page)
    const track = strip.locator("ol").first()

    await expect.poll(() => strip.getAttribute("data-work-strip")).toBe("working")
    await expect.poll(() => phaseStates(strip)).toEqual(["done", "current", "upcoming"])
    const workingLeft = await leftOf(track)

    await room.waitForEvent("turn-finished")
    await expect
      .poll(() => strip.locator("[data-result]").getAttribute("data-result"))
      .toBe("background")
    expect(await leftOf(track)).toBe(workingLeft)

    await room.page.emulateMedia({ reducedMotion: "no-preference" })
    await expect.poll(() => currentLineAnimationOf(strip)).toContain("work-strip-segment-fill")
  })

  test("1024x768 で許可の答え待ちが届くと、今の区間が答え待ちになり、一文は無く、札の口は覆われない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-ask-medium",
      scene: "work-strip-ask",
      viewport: "medium",
      domRoots: ["work-strip"],
    })
    const strip = stripOf(room.page)

    await expect.poll(() => phaseStates(strip)).toEqual(["done", "asking"])
    await expect(nowStatementOf(room.page)).toHaveCount(0)
    const inquiry = room.page.getByRole("region", { name: "お伺い" })
    for (const name of ["許可", "拒否"]) {
      await expectUncovered(inquiry.getByRole("radio", { name }))
    }
    await expectUncovered(inquiry.getByRole("button", { name: /これで答える/ }))

    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("1024x768 でも、質問の選択肢と「次へ」は帯にも札にも覆われない", async ({ run }) => {
    const room = await run.open({
      scenario: "work-strip-question",
      scene: "work-strip-question",
      viewport: "medium",
      domRoots: ["main"],
    })
    const main = room.page.locator('[data-region="main"]')

    await expect.poll(() => phaseStates(stripOf(room.page))).toEqual(["done", "asking", "upcoming"])
    const options = main.locator("label:has(input[type=radio])")
    expect(await options.count()).toBe(3)
    for (const option of await options.all()) {
      await expectUncovered(option)
    }
    await expectUncovered(main.getByRole("button", { name: "次へ", exact: true }))
  })

  test("長いレポートの末尾まで転がすと、最後の段落は帯に覆われない", async ({ run }) => {
    const room = await run.open({
      scenario: "work-strip-long-report",
      scene: "work-strip-long-report-quick",
      viewport: "medium",
      domRoots: ["main"],
    })
    await room.waitForEvent("turn-finished")
    await expect.poll(() => stripOf(room.page).getAttribute("data-work-strip")).toBe("finished")

    await scrollMainToBottom(room.page)
    await expectUncovered(
      room.page.locator('[data-region="main"] p', { hasText: "これが本文の最後の段落" }),
    )
  })

  test("レーンが2つの依頼は、手順の新しいレーンを追い、止まったレーンをタブの四角の印と「手順」の畳みで知らせ、面を開いたまま押したタブと ↑↓ で選んだレーンに替わる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-lanes",
      scene: "work-strip-lanes",
      viewport: "large",
      domRoots: ["work-strip"],
    })
    const strip = stripOf(room.page)
    const selected = strip.getByRole("tab", { selected: true })
    const tabB = strip.getByRole("tab", { name: /^T-b、/u })

    await room.waitForEvent("workflow-step-started", 1)
    await expect(selected).toHaveAttribute("aria-label", /^T-b、動いている、/u)
    await expect(strip).toContainText("架空のレビュー")

    await room.waitForEvent("workflow-step-started", 2)
    await expect(selected).toHaveAttribute("aria-label", /^T-a、動いている、/u)
    await expect(strip).toContainText("架空の索引の形を決める")

    await room.waitForEvent("background-tasks-changed", 2)
    await expect(tabB).toHaveAttribute("aria-label", "T-b、止めた、架空の並び順を調整する")
    await expect(tabB.locator("[data-mark='square']")).toHaveCount(1)
    const toggle = strip.getByRole("button", { name: "手順", exact: true })
    await toggle.click()
    const list = room.page.getByRole("region", { name: "依頼の手順" })
    const openLane = list.getByRole("region", { name: "T-a の工程表" })
    const foldedLane = list.getByRole("button", { name: "T-b 架空の並び順を調整する、止めた" })
    await expect(openLane).toBeVisible()
    await expect(foldedLane).toBeVisible()
    expect((await boxOf(openLane)).bottom).toBeLessThanOrEqual((await boxOf(foldedLane)).top)
    await room.page.keyboard.press("ArrowDown")
    await expect(selected).toHaveAttribute("aria-label", /^T-b、/u)
    await expect(list.getByRole("region", { name: "T-b の工程表" })).toBeVisible()
    await room.page.keyboard.press("ArrowUp")
    await expect(selected).toHaveAttribute("aria-label", /^T-a、/u)
    await expect(openLane).toBeVisible()

    await tabB.click()
    await expect(selected).toHaveAttribute("aria-label", /^T-b、止めた、/u)
    await expect(list.getByRole("region", { name: "T-b の工程表" })).toBeVisible()
    await expect(tabB).toBeFocused()
    await tabB.press("ArrowLeft")
    await expect(selected).toHaveAttribute("aria-label", /^T-a、/u)
    await expect(openLane).toBeVisible()
  })

  test("新しい依頼が届いても、前の依頼のレーンは区分の見出しの下に残り、フェーズの名前はレーンのワークプランの名前で出て、マージ待ちのレーンを開くと工程表が出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "work-strip-lanes-carried",
      scene: "work-strip-lanes-carried",
      viewport: "large",
      domRoots: [],
    })
    const strip = stripOf(room.page)
    const selected = strip.getByRole("tab", { selected: true })
    const more = room.page.getByRole("button", { name: /^レーンを選ぶ/ })

    await room.waitForEvent("work-plan", 2)
    await expect(selected).toHaveAttribute("aria-label", /^メイン、動いている、/u)
    await expect(strip.getByRole("tab")).toHaveCount(4)
    await expect(more).toHaveCount(0)

    await room.resize(VIEWPORTS.phone)
    await expect(more).toHaveAttribute(
      "aria-label",
      "レーンを選ぶ（ほかに 3 レーン。動いている 2・マージ待ち 1）",
    )
    await more.click()
    const sheet = room.page.getByRole("dialog", { name: "レーンを選ぶ" })
    await advanceClockUntilVisible(room.page, sheet.getByRole("group", { name: "この依頼" }))
    await expect(sheet.getByRole("group", { name: /^前の依頼のレーン/u })).toBeVisible()
    await expect(sheet.getByRole("button", { name: /T-c.*架空の送り出し/u })).toBeVisible()
    await room.page.keyboard.press("Escape")
    await expect
      .poll(async () => {
        await room.page.clock.runFor(100)
        return sheet.count()
      })
      .toBe(0)
    await room.resize(VIEWPORTS.large)
    await expect(more).toHaveCount(0)

    await strip.getByRole("button", { name: "手順", exact: true }).click()
    const list = room.page.getByRole("region", { name: "依頼の手順" })
    await expect(list.getByRole("region", { name: "前の依頼のレーン" })).toBeVisible()
    await list.getByRole("button", { name: /^T-c / }).click()
    await expect(selected).toHaveAttribute("aria-label", /^T-c、マージ待ち、/u)
    const openLane = list.getByRole("region", { name: "T-c の工程表" })
    await expect(openLane).toContainText("架空の送り出し")
    await expect(openLane).not.toContainText("ship")
  })
})

async function nowStatementText(page: Page): Promise<string> {
  return (await nowStatementOf(page).textContent()) ?? ""
}

/**
 * 一文の中で、右端が一文の器からはみ出している字の塊。
 * 「…」で縮める塊（対象の頭・最後の語・添え書き）は除き、残り（つなぎ・動詞・秒）を測る。
 */
async function clippedTextOf(now: Locator): Promise<readonly string[]> {
  return now.evaluate((container) => {
    const sentence = container.lastElementChild
    if (sentence === null) return ["(一文なし)"]
    const limit = container.getBoundingClientRect().right + 0.5
    const leaves = [...sentence.querySelectorAll("span")].filter(
      (span) => span.children.length === 0,
    )
    const fixed = leaves.filter((span) => getComputedStyle(span).textOverflow !== "ellipsis")
    return fixed
      .filter((span) => span.getBoundingClientRect().right > limit)
      .map((span) => span.textContent ?? "")
  })
}

async function topOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().top)
}

async function leftOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().left)
}

async function boxOf(locator: Locator): Promise<{
  top: number
  bottom: number
  right: number
  height: number
  width: number
  left: number
}> {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return {
      top: box.top,
      bottom: box.bottom,
      right: box.right,
      left: box.left,
      height: box.height,
      width: box.width,
    }
  })
}

/** 今の区間の線の上を伸びる線（`::after`）の動きの名前。動いていなければ "none"。 */
async function currentLineAnimationOf(strip: Locator): Promise<string> {
  return strip
    .locator("[data-segment-state='current'] > span")
    .first()
    .evaluate((line) => getComputedStyle(line, "::after").animationName)
}

async function scrollMainToBottom(page: Page): Promise<void> {
  await page.locator('[data-region="main"]').evaluate((region) => {
    region.scrollTop = region.scrollHeight
  })
}

/** 要素を見える位置へ転がしたあと、中心の点で当たる要素がその要素の中にある（帯にも札にも覆われていない）。 */
async function expectUncovered(locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded()
  const hit = await locator.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const found = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return found !== null && element.contains(found)
  })
  expect(hit).toBe(true)
}
