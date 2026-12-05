// 補完のあとの元に戻す（⌘Z）・やり直す（⌘⇧Z）の手順。Chromium と WebKit の E2E が開いた部屋で同じ手順を流す。
// WebKit は打鍵をまとめて1手にするので、ブラウザごとの手数ではなく、入力欄に入らないはずの字で確かめる。

import type { Page } from "playwright-core"

import { expect } from "./room-fixture.ts"
import type { ScenarioOptions, ScenarioRoom } from "./scenario-open.ts"

/** 手順が要る部屋の形。名前だけをファイルごとに変える。 */
export const COMPOSER_UNDO_ROOM = {
  scene: "none",
  viewport: "wide",
  domRoots: [],
} as const satisfies Omit<ScenarioOptions, "scenario">

/** 素の `<textarea>` で補完して送ったあとに打った字を ⌘Z で戻しても、送る前の補完の文も送った文も戻らない。 */
export async function undoAfterSendingInTextArea(room: ScenarioRoom): Promise<void> {
  const { page } = room
  const textArea = page.locator("textarea")
  await textArea.click()
  await confirmSlashCompletion(page)
  await expect(textArea).toHaveValue(COMPLETED)

  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(SENT)
  await page.keyboard.press("Meta+Enter")
  await room.waitForEvent("request")
  await expect(textArea).toHaveValue("")
  await expect(textArea).toBeFocused()

  await page.keyboard.type("new")
  const undone = await valuesAfterEachPress(page, UNDO, UNDO_COUNT, () => textArea.inputValue())
  expect(undone.filter(holdsTextBeforeSending)).toEqual([])
}

/** 素の `<textarea>` で補完のあとに打った字を ⌘Z で戻し ⌘⇧Z でやり直しても、打っていない字が入らない。 */
export async function undoRedoAfterCompletionInTextArea(room: ScenarioRoom): Promise<void> {
  const { page } = room
  const textArea = page.locator("textarea")
  await textArea.click()
  await confirmSlashCompletion(page)
  await expect(textArea).toHaveValue(COMPLETED)

  await page.keyboard.type("xyz")
  const read = (): Promise<string> => textArea.inputValue()
  const values = [
    ...(await valuesAfterEachPress(page, UNDO, UNDO_COUNT, read)),
    ...(await valuesAfterEachPress(page, REDO, REDO_COUNT, read)),
  ]
  const typedStates = ["", "/", COMPLETED, `${COMPLETED}x`, `${COMPLETED}xy`, `${COMPLETED}xyz`]
  expect(values.filter((value) => !typedStates.includes(value))).toEqual([])
}

/** マークダウンエディタで補完して送ったあとに打った字を ⌘Z で戻しても、送る前の補完の文も送った文も戻らない。 */
export async function undoAfterSendingInEditor(room: ScenarioRoom): Promise<void> {
  const { page } = room
  const editor = page.locator(".cm-content")
  await page.getByRole("button", { name: "マークダウンエディタで書く" }).click()
  await editor.click()
  await confirmSlashCompletion(page)
  expect(await editor.innerText()).toBe(COMPLETED)

  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(SENT)
  await page.keyboard.press("Meta+Enter")
  await room.waitForEvent("request")
  await expect(editor).not.toContainText(SENT)
  await expect(editor).toBeFocused()

  await page.keyboard.type("new")
  const undone = await valuesAfterEachPress(page, UNDO, UNDO_COUNT, () => editor.innerText())
  expect(undone.filter(holdsTextBeforeSending)).toEqual([])
}

const COMPLETED = "/clear "
const SENT = "送った架空の依頼"
const UNDO = "ControlOrMeta+z"
const REDO = "ControlOrMeta+Shift+z"
const UNDO_COUNT = 4
const REDO_COUNT = 3

/** 空の入力欄に `/` を打ち、先頭の候補 `/clear` を Tab で確定する。 */
async function confirmSlashCompletion(page: Page): Promise<void> {
  await page.keyboard.type("/")
  await page.getByText("/clear", { exact: true }).waitFor()
  await page.keyboard.press("Tab")
}

/** `key` を `count` 回押し、押すたびの入力欄の字を返す。 */
async function valuesAfterEachPress(
  page: Page,
  key: string,
  count: number,
  read: () => Promise<string>,
): Promise<readonly string[]> {
  const values: string[] = []
  for (const _ of Array.from({ length: count })) {
    await page.keyboard.press(key)
    values.push(await read())
  }
  return values
}

function holdsTextBeforeSending(value: string): boolean {
  return value.includes(COMPLETED.trim()) || value.includes(SENT)
}
