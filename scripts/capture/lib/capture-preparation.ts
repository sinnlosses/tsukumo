// 撮る前にページへ当てる操作の型と当て方。撮影の道具が同じ語彙で操作を並べるために共有する。

import type { Page } from "playwright-core"

import { positiveIntegerArgument } from "../../shared/positive-integer-argument.ts"
import { fictionalPng } from "./fictional-png.ts"
import { nonNegativeIntegerArgument } from "./non-negative-integer-argument.ts"

/**
 * 撮る前に当てる操作。ここに並べたものだけにする。
 *
 * - `scroll`: その要素が見えるところまで、それを囲む領域の内側を送る
 * - `scroll-element`: その要素自身を上端から指定の px まで転がす（区画の内側の一覧の影）
 * - `click`: 押す（モーダルを開くボタン・狭いビューポートのタブ）
 * - `click-if-shown`: 要素があれば押し、無ければ何もせず当たった扱いにする（ビューポートの幅で出たり出なかったりする口）
 * - `hover`: 触れる（押すと状態が進んでしまう場所）
 * - `type`: 入力欄に打つ（`/` と `@` の補完）
 * - `attach`: file 入力へ架空の単色の画像を枚数だけ添える（入力欄の添付の札）
 * - `attach-documents`: file 入力へ架空の PDF とテキストを交互に件数だけ添える（入力欄の文書の札）
 * - `hash`: `location.hash` を書いて画面を移す（キャラクター画面・作る画面）
 * - `press`: キーを押す（モーダルの Esc での閉じ）
 * - `advance`: 偽の時計をミリ秒だけ進める（時間が経つと出る画）
 * - `wait`: 要素が出るのを待つ（`hash` で開いた画面の読み込みなど）
 * - `local-storage`: `localStorage` に値を書いてページを読み直す（利用者の端末に覚えた選び方が効く画）
 */
export type Preparation =
  | { readonly kind: "scroll"; readonly selector: string }
  | { readonly kind: "scroll-element"; readonly selector: string; readonly top: number }
  | { readonly kind: "click"; readonly selector: string }
  | { readonly kind: "click-if-shown"; readonly selector: string }
  | { readonly kind: "hover"; readonly selector: string }
  | { readonly kind: "type"; readonly selector: string; readonly text: string }
  | { readonly kind: "attach"; readonly selector: string; readonly count: number }
  | { readonly kind: "attach-documents"; readonly selector: string; readonly count: number }
  | { readonly kind: "hash"; readonly hash: string }
  | { readonly kind: "press"; readonly key: string }
  | { readonly kind: "advance"; readonly ms: number }
  | { readonly kind: "wait"; readonly selector: string }
  | { readonly kind: "local-storage"; readonly key: string; readonly value: string }

/** `wait` が要素の出現を待つ上限（ミリ秒）。`bd` の読みなど、ほかの手より遅いものを待つ。 */
const WAIT_TIMEOUT_MS = 40_000

/** `apply` が false を返した手を集める。`stop` は最初の外れで打ち切る。 */
export async function collectMisses(
  steps: readonly Preparation[],
  apply: (step: Preparation) => Promise<boolean>,
  onMiss: "stop" | "continue",
): Promise<readonly Preparation[]> {
  const missed: Preparation[] = []
  for (const step of steps) {
    if (!(await apply(step))) {
      missed.push(step)
      if (onMiss === "stop") {
        break
      }
    }
  }
  return missed
}

/** 操作を1つ当てる。当たったら true、要素が見つからないなどで当たらなければ false。 */
export async function applyPreparation(
  page: Page,
  step: Preparation,
  timeoutMs: number,
): Promise<boolean> {
  try {
    switch (step.kind) {
      case "scroll":
        await page.locator(step.selector).first().scrollIntoViewIfNeeded({ timeout: timeoutMs })
        break
      case "scroll-element":
        await page
          .locator(step.selector)
          .first()
          .evaluate(
            (element, top) => {
              element.scrollTop = top
            },
            step.top,
            { timeout: timeoutMs },
          )
        break
      case "click":
        await page.locator(step.selector).first().click({ timeout: timeoutMs })
        break
      case "click-if-shown":
        if ((await page.locator(step.selector).count()) > 0) {
          await page.locator(step.selector).first().click({ timeout: timeoutMs })
        }
        break
      case "hover":
        await page.locator(step.selector).first().hover({ timeout: timeoutMs })
        break
      case "type":
        await page
          .locator(step.selector)
          .first()
          .pressSequentially(step.text, { timeout: timeoutMs })
        break
      case "attach":
        await page
          .locator(step.selector)
          .first()
          .setInputFiles(attachments(step.count), { timeout: timeoutMs })
        break
      case "attach-documents":
        await page
          .locator(step.selector)
          .first()
          .setInputFiles(documentAttachments(step.count), { timeout: timeoutMs })
        break
      case "press":
        await page.keyboard.press(step.key)
        break
      case "advance":
        await page.clock.runFor(step.ms)
        break
      case "wait":
        await page.waitForSelector(step.selector, { timeout: WAIT_TIMEOUT_MS })
        break
      case "hash":
        await page.evaluate((hash: string) => {
          window.location.hash = hash
        }, step.hash)
        break
      case "local-storage":
        await page.evaluate(
          ([key, value]: readonly [string, string]) => {
            window.localStorage.setItem(key, value)
          },
          [step.key, step.value] as const,
        )
        await page.reload()
        break
    }
    return true
  } catch {
    return false
  }
}

/** 当てられなかった手を1行で言う（何が出ていない画像なのかを読み手が分かるように）。 */
export function describePreparation(step: Preparation): string {
  switch (step.kind) {
    case "scroll":
      return `${step.selector} が見えるまで送る`
    case "scroll-element":
      return `${step.selector} を ${String(step.top)}px まで転がす`
    case "click":
      return `${step.selector} を押す`
    case "click-if-shown":
      return `${step.selector} があれば押す`
    case "hover":
      return `${step.selector} に触れる`
    case "type":
      return `${step.selector} に ${step.text} と打つ`
    case "attach":
      return `${step.selector} に画像を ${String(step.count)} 枚添える`
    case "attach-documents":
      return `${step.selector} に文書を ${String(step.count)} 件添える`
    case "hash":
      return `location.hash に ${step.hash} を書く`
    case "press":
      return `${step.key} キーを押す`
    case "advance":
      return `時計を ${String(step.ms)}ms 進める`
    case "wait":
      return `${step.selector} が出るのを待つ`
    case "local-storage":
      return `localStorage の ${step.key} に ${step.value} を書いて読み直す`
  }
}

export function describeCatalogMiss(
  entryName: string,
  sizeName: string,
  step: Preparation,
): string {
  return `当てられなかった: ${entryName}（${sizeName}）: ${describePreparation(step)}`
}

/** 準備を表す旗。`parseArgs` の `options` に混ぜて使う。 */
export const PREPARATION_OPTIONS = {
  click: { type: "string" },
  hover: { type: "string" },
  "wait-after": { type: "string" },
  hash: { type: "string" },
  press: { type: "string" },
  advance: { type: "string" },
  type: { type: "string" },
  attach: { type: "string" },
  "attach-documents": { type: "string" },
  "scroll-element": { type: "string" },
  "local-storage": { type: "string" },
} as const

/** `parseArgs` の `tokens` のうち、準備の読みが見る形。 */
export type ArgumentToken =
  | { readonly kind: "option"; readonly name: string; readonly value?: string }
  | { readonly kind: "positional"; readonly value: string }
  | { readonly kind: "option-terminator" }

/**
 * 準備の旗を、現れた順に操作へ読む。`--type <selector> <text>`・`--scroll-element <selector> <px>`・`--attach <selector> <枚数>`・`--attach-documents <selector> <件数>`・`--local-storage <鍵> <値>` は、
 * 旗の直後の位置引数を2つ目の値として使い、その token の位置を `textTokenIndexes` に返す。
 * 2つ目の値が無い・`--advance` が正の整数でない・`--scroll-element` の px が 0 以上の整数でないときは undefined。
 */
export function readPreparations(tokens: readonly ArgumentToken[]):
  | {
      readonly preparations: readonly Preparation[]
      readonly textTokenIndexes: ReadonlySet<number>
    }
  | undefined {
  const preparations: Preparation[] = []
  const textTokenIndexes = new Set<number>()
  for (const [index, token] of tokens.entries()) {
    if (token.kind !== "option" || token.value === undefined) {
      continue
    }
    const value = token.value
    switch (token.name) {
      case "click":
        preparations.push({ kind: "click", selector: value })
        break
      case "hover":
        preparations.push({ kind: "hover", selector: value })
        break
      case "wait-after":
        preparations.push({ kind: "wait", selector: value })
        break
      case "hash":
        preparations.push({ kind: "hash", hash: value })
        break
      case "press":
        preparations.push({ kind: "press", key: value })
        break
      case "advance": {
        const ms = positiveIntegerArgument.safeParse(value)
        if (!ms.success) {
          return undefined
        }
        preparations.push({ kind: "advance", ms: ms.data })
        break
      }
      case "scroll-element": {
        const next = tokens[index + 1]
        const top =
          next?.kind === "positional" ? nonNegativeIntegerArgument.safeParse(next.value) : undefined
        if (top?.success !== true) {
          return undefined
        }
        textTokenIndexes.add(index + 1)
        preparations.push({ kind: "scroll-element", selector: value, top: top.data })
        break
      }
      case "attach": {
        const next = tokens[index + 1]
        const count =
          next?.kind === "positional" ? positiveIntegerArgument.safeParse(next.value) : undefined
        if (count?.success !== true) {
          return undefined
        }
        textTokenIndexes.add(index + 1)
        preparations.push({ kind: "attach", selector: value, count: count.data })
        break
      }
      case "attach-documents": {
        const next = tokens[index + 1]
        const count =
          next?.kind === "positional" ? positiveIntegerArgument.safeParse(next.value) : undefined
        if (count?.success !== true) {
          return undefined
        }
        textTokenIndexes.add(index + 1)
        preparations.push({ kind: "attach-documents", selector: value, count: count.data })
        break
      }
      case "local-storage": {
        const next = tokens[index + 1]
        if (next?.kind !== "positional") {
          return undefined
        }
        textTokenIndexes.add(index + 1)
        preparations.push({ kind: "local-storage", key: value, value: next.value })
        break
      }
      case "type": {
        const text = tokens[index + 1]
        if (text?.kind !== "positional") {
          return undefined
        }
        textTokenIndexes.add(index + 1)
        preparations.push({ kind: "type", selector: value, text: text.value })
        break
      }
    }
  }
  return { preparations, textTokenIndexes }
}

/** 件数ぶんの架空の文書。奇数番目が PDF（先頭 `%PDF-`）、偶数番目が長いファイル名のテキスト。 */
function documentAttachments(count: number): { name: string; mimeType: string; buffer: Buffer }[] {
  return Array.from({ length: count }, (_, index) =>
    index % 2 === 0
      ? {
          name: "架空の仕様書.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from(`%PDF-1.4\n${"架空の本文\n".repeat(2000)}`),
        }
      : {
          name: "架空の長いファイル名の議事メモ_2026年12月の振り返りと次の計画.md",
          mimeType: "",
          buffer: Buffer.from("# 架空のメモ\n\n架空の本文。\n"),
        },
  )
}

const ATTACHMENT_SIZE = 64

/** 枚数ごとに色を変えた架空の単色の PNG。ディスクには置かない。 */
function attachments(count: number): { name: string; mimeType: string; buffer: Buffer }[] {
  return Array.from({ length: count }, (_, index) => ({
    name: `fictional-${String(index + 1)}.png`,
    mimeType: "image/png",
    buffer: fictionalPng(ATTACHMENT_SIZE, ATTACHMENT_SIZE, [
      (60 + index * 70) % 256,
      (140 + index * 40) % 256,
      (200 - index * 50 + 256) % 256,
    ]),
  }))
}
