import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import type { Locator, Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { git, initGitRepository } from "../fixture/git-repository.ts"
import { FOLD_FIND_ROOM, findInsideClosedFold } from "./fold-find-procedure.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"
import { nextAnimationFrame } from "./scenario-wait.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: report → メインビュー（記法の一覧・グラフ・やり取りの列の畳み・列のやり取りの行・字を選んで入力欄へ引く・
//   次の一手のカードとお願いの選択肢の札で入力欄へ下書きを入れる）
// 場面: `notation`・`report-chart`（ベンダのスクリプトが描く）・`a2ui-surface-sample`（`components` の記録を A2UI の面で描く）・
//   `a2ui-interactive-sample`（`Table` の種別のバッジで行が絞られ、列名のボタンで並べ替わる）・
//   `a2ui-parameter-sample`（つまみを振ると `Stats` の値・`Paragraph` の文・`Chart` の強調が変わり、開き直すと初期値に戻る）・
//   `long-report-quick`（800x768 ではやり取りの列が既定で開き、畳むの選択が読み込み直しても残り、狭いビューポートでは列を出さない）・
//   `turn-outline`（5件のやり取りが結果の印つきで並び、やり取りの行で Enter を押すとそのやり取りへ移る）・
//   `reply-next`（本文の字を選ぶと「引いて聞く」が出て、押すと入力欄の頭に `> ` つきの引用と空行が入りフォーカスが移る。
//   「次の一手」のカードを押すと入力欄に下書きが入ってフォーカスが移り、会話へは送られない）・
//   `report-favor-options-two`（お願いの選択肢の札を押すと入力欄に下書きが入り、会話へは送られない）・
//   `reading-position`（別のやり取りへ移って戻ると、読んでいた見出しが同じ位置にあり、初めて開くやり取りは先頭から見える）・
//   `report-caption`（閉じた畳みの中の語にページ内検索が当たる。期待値は撮らず window.find の当たりで判定する）
// 残す理由: 流れ（4.1）。実寸（ベンダの描画・コンテナクエリ）。画像の部品は `markdown-renderer` の単体が持つ（格納先の経路はお伺いの preview の画像）
// 流れ: レポートで選んだ語を「読みにくい語」に登録して外す（結果は帯の中の1行・保存先は語と日時だけ）
// 場面: `reply-next`（本文の語をマウスで引いて選び「読みにくい語」を押すと、帯に結果が出て保存先に語と日時の1行が入り、
//   口が「読みにくい語から外す」に替わる。押すと保存先からその行が消える。文を選ぶと「読みにくい語」は出ない）
// 残す理由: 流れ（4.1）。語の判定・結果の表示・保存の行は単体と手続きのテストも持つ
// 流れ: レポートの押せるパスに重ねる → ファイルの中身の浮き
// 場面: `report-file-peek`（行番号つきのパスに重ねると、指した行が浮きの見える範囲に送られていて、
//   浮きの上へポインタを動かしてホイールで送っても閉じない。390x844 で折り返したパスの上に出た浮きは、パスのどの行も覆わず、
//   重ねた1行目の点はパスが受け、浮きの頭の行の点は浮きが受ける）
// 残す理由: 実寸（行の箱の高さと送り位置・パスから浮きへ渡るポインタの移動・ホイールのスクロール・折り返したパスの行の箱と浮きの置き場所・
//   浮きとナビの帯の重なりの順）。中身と閉じる規則は `repository-link` の単体が持つ

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("report → メインビュー", () => {
  test("記法の一覧がメインビューに描かれる", async ({ run }) => {
    const room = await run.open({
      scenario: "report-notation",
      scene: "notation",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("部品の一覧で受けた report が A2UI の面で節・表・図として描かれる", async ({ run }) => {
    const room = await run.open({
      scenario: "a2ui-surface",
      scene: "a2ui-surface-sample",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("操作できる Table は、種別のバッジで行が絞られ、列名のボタンで並べ替わる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "a2ui-interactive",
      scene: "a2ui-interactive-sample",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.page
      .getByRole("group", { name: "絞り込み" })
      .getByRole("button", { name: /^乙/ })
      .click()
    await room.page.getByRole("button", { name: "件数", exact: true }).click()
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("触れるレポートは、つまみを振ると数・文・図の強調が変わり、開き直すと初期値に戻る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "a2ui-parameter",
      scene: "a2ui-parameter-sample",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const slider = room.page.getByRole("slider", { name: "worker 数" })
    const check = room.page.getByRole("switch", { name: /E2E を含める/ })
    const body = room.page.locator("[data-report-body]").filter({ visible: true })
    await expect(slider).toBeEnabled()
    await expect(body).toContainText("いまの w = 4 は最速より 8 秒遅い")
    await expect(body).toContainText("84")
    // 強調の位置は、図へ渡った設定の `tsukumo-series` から読む（塗り分けは目視の領分）。
    const emphasizedBars = async (): Promise<unknown> => {
      // 描画のフレームが回らないと交差の通知が届かず、図が読み込まれない。
      await nextAnimationFrame(room.page)
      return room.page.evaluate(() => {
        const canvas = [...document.querySelectorAll("canvas")].find((c) => c.offsetParent !== null)
        const getChart: unknown = Reflect.get(Reflect.get(globalThis, "Chart") ?? {}, "getChart")
        if (canvas === undefined || typeof getChart !== "function") {
          return undefined
        }
        return getChart(canvas)?.config.options.plugins["tsukumo-series"].emphasis
      })
    }
    await body.locator("canvas").scrollIntoViewIfNeeded()
    await room.page.clock.runFor(1000)
    await expect.poll(emphasizedBars).toEqual([5])

    await slider.focus()
    await room.page.keyboard.press("Home")
    await room.page.keyboard.press("ArrowRight")
    await expect(body).toContainText("いまの w = 2 は最速より 56 秒遅い")
    await expect(body).toContainText("132")
    await expect.poll(emphasizedBars).toEqual([5])

    await check.check()
    await expect(body).toContainText("E2E を含めると")
    await expect(body).toContainText("360")
    await expect.poll(emphasizedBars).toEqual([7])

    await room.page.reload({ waitUntil: "domcontentloaded" })
    await expect(slider).toHaveAttribute("aria-valuenow", "4")
    await expect(check).not.toBeChecked()
    await expect(body).toContainText("いまの w = 4 は最速より 8 秒遅い")
    await body.locator("canvas").scrollIntoViewIfNeeded()
    await room.page.clock.runFor(1000)
    await expect.poll(emphasizedBars).toEqual([5])
  })

  test("chart の塊が種類ごとにグラフとして描かれる", async ({ run }) => {
    const room = await run.open({
      scenario: "report-chart",
      scene: "report-chart",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("最終レポートの後ろの区画「次の一手」のカードを押すと、入力欄に下書きが入ってフォーカスが移り、会話へは送られない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-reply-next",
      scene: "reply-next",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const section = room.page.getByRole("region", { name: "次の一手" })
    const button = section.getByRole("button", { name: "続ける を入力欄へ" })
    await button.waitFor()
    await button.click()

    const textArea = room.page.locator("textarea")
    await expect.poll(() => textArea.inputValue()).toBe("案Aの移行の手順を書いて。")
    await expect
      .poll(() => room.page.evaluate(() => document.activeElement?.tagName))
      .toBe("TEXTAREA")
  })

  test("お願いの選択肢の札を押すと、入力欄に下書きが入り、会話へは送られない", async ({ run }) => {
    const room = await run.open({
      scenario: "report-favor-options",
      scene: "report-favor-options-two",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const choice = room.page.getByRole("button", { name: /表形式/ })
    await choice.waitFor()
    await choice.click()

    const textArea = room.page.locator("textarea")
    await expect.poll(() => textArea.inputValue()).toBe("書き出しは表形式で進めて。")
    await expect(choice).toHaveAttribute("aria-pressed", "true")
    await expect(
      room.page.locator("[data-report-body]").getByText("書き出しは表形式で進めて。"),
    ).toHaveCount(0)
  })

  test("本文の語を選んで「読みにくい語」を押すと結果が帯に出て外す口に替わり、文を選ぶと「引いて聞く」だけが出て、押すと入力欄の頭に引用が入ってフォーカスが移る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-selection-point",
      scene: "reply-next",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const conclusion = room.page
      .locator("[data-report-body]")
      .getByText(/^架空の結論/)
      .filter({ visible: true })
      .first()
    await conclusion.waitFor()

    await dragOverWord(room.page, "置き場")
    const hardWord = room.page.getByRole("button", { name: "読みにくい語", exact: true })
    await hardWord.click()
    await expect(room.page.locator("output")).toHaveText("読みにくい語に登録した")
    const storePath = join(room.home, TSUKUMO_HOME_PLACES.fakeUserPlainWords)
    expect(
      (await readFile(storePath, "utf8"))
        .trimEnd()
        .split("\n")
        .map((line): unknown => JSON.parse(line)),
    ).toEqual([{ word: "置き場", at: expect.any(String) }])

    const unregister = room.page.getByRole("button", { name: "読みにくい語から外す" })
    await expect.poll(() => countWithClockRunning(room.page, unregister)).toBe(1)
    await unregister.click()
    await expect(room.page.locator("output")).toHaveText("読みにくい語から外した")
    expect(await readFile(storePath, "utf8")).toBe("")
    await expect.poll(() => countWithClockRunning(room.page, hardWord)).toBe(1)

    await conclusion.click({ clickCount: 3 })
    const ask = room.page.getByRole("button", { name: "引いて聞く" })
    await ask.waitFor()
    await expect(hardWord).toHaveCount(0)
    await ask.click()

    const textArea = room.page.locator("textarea")
    await expect(textArea).toHaveCount(1)
    await expect.poll(() => textArea.inputValue()).toMatch(/^> 架空の結論.*\n\n$/)
    await expect
      .poll(() => room.page.evaluate(() => document.activeElement?.tagName))
      .toBe("TEXTAREA")
    await ask.waitFor({ state: "hidden" })
  })

  test("閉じた畳みの中の語にページ内検索が当たる", async ({ run }) => {
    await findInsideClosedFold(
      await run.open({ ...FOLD_FIND_ROOM, scenario: "fold-find-chromium" }),
    )
  })

  test("やり取りの列は既定で開き、畳むを選ぶと読み込み直しても畳んだまま、狭い画面（760px 以下）では列を出さない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-outline-compact",
      scene: "long-report-quick",
      viewport: "compact",
      domRoots: ["turn-outline"],
    })

    await room.waitForEvent("turn-finished")
    await room.page.getByRole("button", { name: "やり取りを畳む" }).waitFor()

    await room.page.getByRole("button", { name: "やり取りを畳む" }).click()
    await room.page.getByRole("button", { name: "やり取りを開く" }).waitFor()
    await room.settleAndMatchPicked(ELAPSED_MS)
    await room.page.reload({ waitUntil: "domcontentloaded" })
    await room.page.getByRole("button", { name: "やり取りを開く" }).waitFor()

    await room.resize(VIEWPORTS.narrow)
    await room.page.locator('nav[aria-label="やり取り"]').waitFor({ state: "hidden" })
  })

  test("やり取りの列の上の段にやり取りが結果の印つきで並び、やり取りの行で Enter を押すとそのやり取りへ移る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-turn-outline",
      scene: "turn-outline",
      viewport: "wide",
      domRoots: ["turn-outline"],
    })

    await room.waitForEvent("turn-finished", 5)
    await room.page.locator('nav[aria-label="やり取り"] [data-level="sub"]').waitFor()
    await room.settleAndMatchPicked(ELAPSED_MS)

    const firstRow = room.page.getByRole("button", {
      name: "完了: 指示をタスクにする（架空の依頼）",
    })
    await firstRow.focus()
    await room.page.keyboard.press("Enter")
    await room.page
      .locator('[data-outline-turn][aria-current="true"]', {
        hasText: "指示をタスクにする（架空の依頼）",
      })
      .waitFor()
    await room.page
      .locator("section", { has: room.page.getByRole("heading", { level: 2, name: "依頼" }) })
      .getByText("指示をタスクにする（架空の依頼）")
      .waitFor()
  })

  test("別のやり取りへ移って戻ると、読んでいた見出しが同じ位置にあり、初めて開くやり取りは先頭から見える", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-reading-position",
      scene: "reading-position",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished", 2)
    const heading = room.page.locator("h3", { hasText: "二の見出し2（架空）" }).filter({
      visible: true,
    })
    await heading.waitFor()
    await heading.evaluate((element) => {
      element.scrollIntoView({ block: "start" })
    })
    const topOf = (): Promise<number> =>
      heading.evaluate((element) => element.getBoundingClientRect().top)
    // 転がり終えて落ち着いた位置を記録する（Scroll Anchoring で動くことがあるので値が止まるまで待つ）。
    await expect
      .poll(async () => {
        const first = await topOf()
        await room.page.waitForTimeout(100)
        return Math.abs((await topOf()) - first)
      })
      .toBeLessThan(1)
    const before = await topOf()
    // 凍らせた時計では rAF が進まないので、読み位置を測るフレームを進める。
    await room.page.clock.runFor(50)

    await room.page.getByRole("button", { name: "完了: 読み位置の一つ目（架空の依頼）" }).click()
    await room.page
      .locator("h3", { hasText: "一の見出し1（架空）" })
      .filter({ visible: true })
      .waitFor()
    const firstHeadingTop = await room.page
      .locator("h3", { hasText: "一の見出し1（架空）" })
      .filter({ visible: true })
      .evaluate((element) => element.getBoundingClientRect().top)
    expect(firstHeadingTop).toBeGreaterThan(0)

    await room.page.getByRole("button", { name: "完了: 読み位置の二つ目（架空の依頼）" }).click()
    await expect.poll(async () => Math.abs((await topOf()) - before)).toBeLessThanOrEqual(2)
  })

  test("行番号つきのパスに重ねると、指した行が浮きの見える範囲にあり、浮きの上へ動かしてホイールで送っても閉じない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-file-peek",
      scene: "report-file-peek",
      viewport: "wide",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    // 場面の最初のパスは 29 行目を指す。
    const link = (await trackPeekedFile(room)).first()

    // 浮きはパスの最後の行の箱に接して出るので、その箱の中央から重ねて、真下へ動かす。
    const at = await link.evaluate((element) => {
      const rect = [...element.getClientRects()].at(-1) ?? element.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })
    const peek = room.page.getByRole("tooltip")
    await room.revealAfterResponse(peek, {
      response: "fileExcerpt",
      baseline: {
        kind: "after-act",
        act: async () => {
          await room.page.mouse.move(at.x, at.y)
          await room.page.clock.runFor(600)
        },
      },
    })

    const code = peek.locator("pre")
    const opened = await code.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const row = element.querySelector('[data-pointed="true"]')?.getBoundingClientRect()
      return {
        scrollTop: element.scrollTop,
        pointedInView: row !== undefined && row.top >= box.top && row.bottom <= box.bottom,
      }
    })
    expect(opened.pointedInView).toBe(true)
    expect(opened.scrollTop).toBeGreaterThan(0)

    const box = await code.boundingBox()
    if (box === null) {
      throw new Error("浮きの行の箱が見えない")
    }
    await room.page.mouse.move(at.x, box.y + box.height / 2, { steps: 8 })
    await room.page.mouse.wheel(0, 120)
    await expect
      .poll(() => code.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(opened.scrollTop)
    await expect(peek).toBeVisible()
  })

  test("折り返したパスの上に出た浮きは、パスのどの行も覆わず、重ねた1行目がそのまま押せて、頭の行がナビの帯に隠れない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-file-peek-above",
      scene: "report-file-peek",
      viewport: "phone",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    // 場面の最初のパスは、狭い幅で2行に折り返し、下には浮きが収まらず、上に出した浮きの頭がナビの帯の高さに届く位置にある。
    const link = (await trackPeekedFile(room)).first()

    const lines = await link.evaluate((element) =>
      [...element.getClientRects()].map((rect) => ({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        top: rect.top,
      })),
    )
    const [firstLine] = lines
    if (firstLine === undefined || lines.length < 2) {
      throw new Error("パスが折り返していない")
    }
    const peek = room.page.getByRole("tooltip")
    await room.revealAfterResponse(peek, {
      response: "fileExcerpt",
      baseline: {
        kind: "after-act",
        act: async () => {
          await room.page.mouse.move(firstLine.x, firstLine.y)
          await room.page.clock.runFor(600)
        },
      },
    })

    // 下に出た浮きはここで落ちる（上に出ていることの確認を兼ねる）。差は座標の丸めの分だけ許す。
    const peekBottom = await peek.evaluate((element) => element.getBoundingClientRect().bottom)
    expect(peekBottom - firstLine.top).toBeLessThan(1)
    // 押下を外へ出さないよう、押さずに、ポインタの下の点を受ける要素で確かめる。
    const hitsPath = await link.evaluate(
      (element, point) => element.contains(document.elementFromPoint(point.x, point.y)),
      firstLine,
    )
    expect(hitsPath).toBe(true)
    const headHit = await peek.evaluate((element) => {
      const head = document.getElementById(`${element.id}-head`)
      if (head === null) {
        return "頭の行が無い"
      }
      const rect = head.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return element.contains(hit) ? "浮き" : `浮きの外（${hit?.tagName ?? "無し"}）`
    })
    expect(headHit).toBe("浮き")
  })
})

/**
 * `report-file-peek` の場面の最初の2つのパスが指すファイルを、浮きの見える高さを超える行数の架空の中身で管理下に置き、
 * 本文の押せるパスが出るまで待つ。返すのは、本文の押せるパスの並び。
 */
async function trackPeekedFile(room: ScenarioRoom): Promise<Locator> {
  const path = "src/server/repository/adapter/repository-file.ts"
  await initGitRepository(room.cwd)
  await mkdir(join(room.cwd, dirname(path)), { recursive: true })
  await writeFile(
    join(room.cwd, path),
    Array.from({ length: 60 }, (_, index) => `// 架空の行 ${String(index + 1)}\n`).join(""),
  )
  await git(room.cwd, "add", path)
  await git(room.cwd, "commit", "--quiet", "-m", "架空のファイル")
  const links = room.page.locator('[data-region="main"] span[role="button"]')
  await room.revealAfterResponse(links.first(), {
    response: "listFiles",
    baseline: {
      kind: "after-act",
      act: () => room.page.reload({ waitUntil: "domcontentloaded" }).then(() => undefined),
    },
  })
  return links
}

/** レポートの本文の中で `word` の字の左端から右端までをマウスで引いて選ぶ（利用者と同じく pointerup で終わる）。 */
async function dragOverWord(page: Page, word: string): Promise<void> {
  const rect = await page.evaluate((target) => {
    const body = document.querySelector("[data-report-body]")
    const walker = document.createTreeWalker(body ?? document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(target) ?? -1
      if (at >= 0 && node.parentElement?.checkVisibility() === true) {
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + target.length)
        const { left, right, top, bottom } = range.getBoundingClientRect()
        return { left, right, middle: (top + bottom) / 2 }
      }
    }
    return undefined
  }, word)
  if (rect === undefined) {
    throw new Error(`本文に「${word}」が見つからない`)
  }
  await page.mouse.move(rect.left + 1, rect.middle)
  await page.mouse.down()
  await page.mouse.move(rect.right - 1, rect.middle, { steps: 4 })
  await page.mouse.up()
}

/**
 * 時計を少し進めてから数える。
 * 凍らせた時計では、手続きの一覧が届いても TanStack Query が描き直しを知らせる `setTimeout` が走らない。
 */
async function countWithClockRunning(page: Page, locator: Locator): Promise<number> {
  await page.clock.runFor(50)
  return locator.count()
}
