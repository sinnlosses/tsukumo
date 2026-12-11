import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: セッションの切り替え（セッションのラベルで開き、↓ と Enter で起こし直す。別のウィンドウで使用中の行は選べず、開いた直後の選びと ↑↓ が飛ばす。
//   左の札のセッション側の行で詳細が開閉し、ボタンで切り替わる。詳細の鉛筆で題を付け直すと札と詳細の見出しが変わる。ピンの行の ↩ では詳細を経ずに切り替わる。⌘K のパレットと ⌘J からも開き、Ctrl+K では開かず、`/` で入力欄へ移る）
// 場面: `session-list`（作り物の一覧を `sessions-changed` で流す。別の作業ツリーの行とピンの行を含む）。
//   使用中の行の場面は `session-switch-occupied`、占有ファイルを置く足場は `ScenarioRoom.home`
// 残す理由: 流れ（4.8）。往復（起こし直しと、ほかのプロセスが書いた占有ファイルを手続き `sessionClaim.occupied` 越しに読むこと）
//
// fake driver は claude を起こさないので、切り替え先の一覧は場面の台本の行をメモリに持つ（題とピンもメモリだけ）。
// 一覧が届くのを待ってから札を押す（場面が流れ終わるのを時間で待たない）。

/** 撮るときの経過（凍らせた瞬間から）。 */
const ELAPSED_MS = 60_000

/** 札の読み上げの名前（部屋の名前・短縮ID・押すと何が起きるか）。 */
const SESSION_TAG = /セッション FA。押すとセッションを切り替える画面を開く/u

/** 場面 `session-list` の2行目（7B）のセッションのID。 */
const OCCUPIED_SESSION_ID = "7b3f0000-0000-4000-8000-000000000001"

/** 場面 `session-list` の2行目（7B）の見出し。題を付け直す相手。 */
const RENAMED_HEADING = "架空の成果の画面に振り返りの口を置きたい"

test.describe("セッションの切り替え", () => {
  test("札で開き、↓ で選んで Enter で切り替えると switchSession が流れて起こし直す", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-enter",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["screen-nav", "session-switcher"],
    })

    await room.waitForEvent("sessions-changed")
    await room.page.getByRole("button", { name: SESSION_TAG }).click()
    const search = room.page.getByRole("combobox", { name: "セッションを探す" })
    await search.waitFor()
    await search.press("ArrowDown")
    await search.press("Enter")
    // 起こし直した代が流す一覧を待つ。
    await room.waitForEvent("sessions-changed", 2)
    expect(await room.page.getByRole("dialog", { name: "セッションを切り替える" }).count()).toBe(0)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  // 別のウィンドウの tsukumo の占有ファイルは、このテストのプロセス（生きている）が書いたことにする。
  test("別のウィンドウが占有ファイルに書いているセッションの行は選べず、開いた直後の選びも ↑↓ も飛ばす", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-occupied",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const claimDir = path.join(room.home, TSUKUMO_HOME_PLACES.sessionClaim)
    mkdirSync(claimDir, { recursive: true })
    writeFileSync(
      path.join(claimDir, `${String(process.pid)}.json`),
      JSON.stringify({ pid: process.pid, sessionIds: [OCCUPIED_SESSION_ID] }),
    )

    const list = room.page.getByRole("listbox", { name: "セッション" })
    const occupied = list.getByRole("option", { name: /別のウィンドウで使用中/u })
    // 時計が止まっているので、使用中の応答を React Query が配るのに要るタイマーは応答のあとで進める。
    await room.revealAfterResponse(occupied, {
      response: "sessionClaim/occupied",
      baseline: {
        kind: "after-act",
        act: () => room.page.getByRole("button", { name: SESSION_TAG }).click(),
      },
    })
    expect(await occupied.getAttribute("aria-disabled")).toBe("true")
    const selected = list.locator('[role="option"][aria-selected="true"]')
    expect(await selected.innerText()).toContain("架空の地図の物差しを決める")

    const search = room.page.getByRole("combobox", { name: "セッションを探す" })
    await search.press("ArrowUp")
    expect(await selected.innerText()).toContain("入力欄の送信ボタンの位置を架空に直す")
    await search.press("ArrowDown")
    expect(await selected.innerText()).toContain("架空の地図の物差しを決める")

    await room.settleAndMatchPicked(ELAPSED_MS)
  })

  test("左の札の「セッション」を押すとセッション側が出て、使用中の行は押せず、行で詳細が開閉して移り、ボタンで切り替わる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-outline-side",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const claimDir = path.join(room.home, TSUKUMO_HOME_PLACES.sessionClaim)
    mkdirSync(claimDir, { recursive: true })
    writeFileSync(
      path.join(claimDir, `${String(process.pid)}.json`),
      JSON.stringify({ pid: process.pid, sessionIds: [OCCUPIED_SESSION_ID] }),
    )
    const outline = room.page.getByRole("navigation", { name: "やり取り" })

    const occupied = outline.locator('button:has([data-occupied="true"])')
    await room.revealAfterResponse(occupied, {
      response: "sessionClaim/occupied",
      baseline: {
        kind: "after-act",
        act: () => outline.getByRole("tab", { name: /セッション/u }).click(),
      },
    })
    await expect(outline.getByRole("group", { name: "今日" })).toBeVisible()
    expect(await occupied.getAttribute("aria-disabled")).toBe("true")

    const detail = room.page.locator("[data-session-detail]")
    const rows = outline.locator('button[data-session-row]:not([aria-disabled="true"])')
    const first = rows.nth(0)
    const second = rows.nth(1)
    await first.click()
    await expect(detail).toBeVisible()
    await expect(first).toHaveAttribute("aria-expanded", "true")
    // 同じ行をもう一度押すと閉じる。
    await first.click()
    await expect(detail).toBeHidden()
    // Esc で閉じ、フォーカスは行へ戻る。
    await first.click()
    await expect(detail).toBeVisible()
    await room.page.keyboard.press("Escape")
    await expect(detail).toBeHidden()
    await expect(first).toBeFocused()
    // 面の外を押すと閉じる。
    await first.click()
    await expect(detail).toBeVisible()
    await room.page.mouse.click(700, 600)
    await expect(detail).toBeHidden()
    // 別の行を押すと、閉じずに詳細がその行へ移る。
    await first.click()
    const firstLabel = await detail.getByRole("region").getAttribute("aria-label")
    await second.click()
    await expect(detail.getByRole("region")).not.toHaveAttribute("aria-label", firstLabel ?? "")
    await expect(second).toHaveAttribute("aria-expanded", "true")
    // ↑ で選び直すと、フォーカスと中身が前の行へ戻る。
    await room.page.keyboard.press("ArrowUp")
    await expect(detail.getByRole("region")).toHaveAttribute("aria-label", firstLabel ?? "")
    await expect(first).toBeFocused()
    // ↓ で戻り、行で Enter を押しただけでは切り替わらない（押したのと同じで閉じる）。ボタンを押すと切り替わり、札は「やり取り」へ戻る。
    await room.page.keyboard.press("ArrowDown")
    await expect(second).toBeFocused()
    await room.page.keyboard.press("Enter")
    await expect(detail).toBeHidden()
    await room.page.keyboard.press("Enter")
    await expect(detail).toBeVisible()
    await detail.getByRole("button", { name: /に切り替える/u }).click()
    await room.waitForEvent("sessions-changed", 2)
    await expect(detail).toBeHidden()
    await expect(outline.getByRole("tab", { name: /セッション/u })).toHaveAttribute(
      "aria-selected",
      "false",
    )
  })

  test("左の札の詳細の鉛筆で題を付け直すと、入力中の Esc では詳細が閉じず、上限を超えて足した字はキャレットを動かさずに断り、Enter で札と詳細の見出しが変わる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-outline-rename",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const outline = room.page.getByRole("navigation", { name: "やり取り" })
    await outline.getByRole("tab", { name: /セッション/u }).click()
    const detail = room.page.locator("[data-session-detail]")
    const row = outline.locator("button[data-session-row]", { hasText: RENAMED_HEADING })
    await row.click()
    await expect(detail).toBeVisible()

    const pencil = detail.getByRole("button", { name: "題を付け直す" })
    const input = detail.getByRole("textbox", { name: "セッションの題" })
    await pencil.click()
    await expect(input).toBeFocused()
    await input.press("Escape")
    await expect(input).toBeHidden()
    await expect(detail).toBeVisible()
    await expect(pencil).toBeFocused()

    await pencil.click()
    // 24字ちょうどの題の途中に足した字は断られ、キャレットはその場に残る。
    // React Compiler は組み立てた画面にだけ掛かるので、単体テストでは確かめられない。
    await input.fill("あいうえおかきくけこさしすせそたちつてとなにぬね")
    await input.evaluate((element: HTMLInputElement) => {
      element.setSelectionRange(5, 5)
    })
    await room.page.keyboard.insertText("足")
    await input.press("Backspace")
    await expect(input).toHaveValue("あいうえかきくけこさしすせそたちつてとなにぬね")

    await input.fill("架空の付け直した題")
    await input.press("Enter")
    await room.waitForEvent("sessions-changed", 2)
    await expect(detail.getByText("架空の付け直した題")).toBeVisible()
    await expect(
      outline.locator("button[data-session-row]", { hasText: "架空の付け直した題" }),
    ).toBeVisible()
    await expect(outline.getByText(RENAMED_HEADING)).toHaveCount(0)
    await expect(outline.getByText("入力欄の送信ボタンの位置を架空に直す")).toBeVisible()
  })

  test("左の札のピンの行の ↩ を押すと、詳細を開かずに1手で切り替わり、札は「やり取り」へ戻る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-outline-return",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const outline = room.page.getByRole("navigation", { name: "やり取り" })
    await outline.getByRole("tab", { name: /セッション/u }).click()
    const pinned = outline.getByRole("group", { name: "ピン留め" })
    await expect(pinned).toBeVisible()
    const detail = room.page.locator("[data-session-detail]")

    await pinned.getByRole("button", { name: "架空の地図の物差しを決めるに戻る" }).click()
    expect(await detail.count()).toBe(0)
    await room.waitForEvent("sessions-changed", 2)

    expect(await detail.count()).toBe(0)
    await expect(outline.getByRole("tab", { name: /セッション/u })).toHaveAttribute(
      "aria-selected",
      "false",
    )
  })

  test("左の札のセッション側の末尾の口で切り替え画面が開く", async ({ run }) => {
    const room = await run.open({
      scenario: "session-switch-outline-more",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const outline = room.page.getByRole("navigation", { name: "やり取り" })
    await outline.getByRole("tab", { name: /セッション/u }).click()

    await outline.getByRole("button", { name: /ほかの作業ツリー・探す/u }).click()
    await room.page.getByRole("dialog", { name: "セッションを切り替える" }).waitFor()
  })

  test("⌘K のパレットは上端に留まって絞ると下から縮み、Enter で切り替え画面を開き、外側のクリックで閉じ、⌘J でも開き、Ctrl+K は入力欄に譲る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "session-switch-palette",
      scene: "session-list",
      viewport: "wide",
      domRoots: ["session-switcher"],
    })
    await room.waitForEvent("sessions-changed")
    const page = room.page
    const palette = page.getByRole("dialog", { name: "コマンドパレット" })
    const switcher = page.getByRole("dialog", { name: "セッションを切り替える" })
    const composer = page.getByRole("textbox", { name: "依頼を書く" })

    await composer.focus()
    await page.keyboard.press("Control+k")
    expect(await palette.count()).toBe(0)

    await page.keyboard.press("Meta+k")
    const search = page.getByRole("combobox", { name: "操作を探す" })
    await expect(search).toHaveAttribute("aria-activedescendant", /.+/u)
    const opened = await palette.boundingBox()
    await search.fill("切り替")
    await expect(palette.getByRole("option")).toHaveCount(1)
    await expect(search).toHaveAttribute("aria-activedescendant", /.+/u)
    const narrowed = await palette.boundingBox()
    expect(narrowed?.y).toBe(opened?.y)
    expect(narrowed?.height ?? 0).toBeLessThan(opened?.height ?? 0)
    await search.press("Enter")
    await switcher.waitFor()
    expect(await palette.count()).toBe(0)

    await page.keyboard.press("Escape")
    await page.locator("body").press("Meta+j")
    await switcher.waitFor()

    await page.keyboard.press("Escape")
    await page.locator("body").press("Meta+k")
    await palette.waitFor()
    // 覆いの左上の角。
    await page.mouse.click(4, 4)
    await expect(palette).toHaveCount(0)

    await composer.blur()
    await page.locator("body").press("/")
    await expect(composer).toBeFocused()
  })
})
