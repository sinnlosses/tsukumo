// 状態のカタログが撮る場面の定義の組み立て。場面は概念ごとのファイルに置く。
// 足すときは疑似セッションに場面を足して、その名前と、撮る前に当てる操作を、合う概念のファイルへ書く。

import { HOME_ENTRIES } from "./catalog-home.ts"
import { NOTATION_ENTRIES } from "./catalog-notation.ts"
import { QUESTION_ENTRIES } from "./catalog-question.ts"
import { REPORT_ENTRIES } from "./catalog-report.ts"
import { SCREEN_ENTRIES } from "./catalog-screen.ts"
import type { CatalogEntry } from "./catalog-type.ts"
import { WORK_PLAN_ENTRIES } from "./catalog-work-plan.ts"

export type { CatalogEntry, HomeSetup, Settle } from "./catalog-type.ts"

/**
 * 並べて見たい状態。網羅はしない — 直したときに崩れやすい場所（答え待ちの箱・ツールの進行・
 * レポートの記法・補完の候補・キャラクター画面）だけを選ぶ。撮る順は、ここに並べた概念の順。
 */
export const CATALOG: readonly CatalogEntry[] = [
  ...QUESTION_ENTRIES,
  ...REPORT_ENTRIES,
  ...NOTATION_ENTRIES,
  ...SCREEN_ENTRIES,
  ...WORK_PLAN_ENTRIES,
  ...HOME_ENTRIES,
]

/**
 * 撮るビューポートの大きさ。広いほうは1枚だけ撮る道具の既定と同じで、狭いほうは切り替えの規則
 * （各機能の `*.module.css` の `max-width: 760px`）の内側に入る幅にしてある。
 *
 * 狭いほうだけページ全体を撮る。縦に積み替わるので、ビューポートに収まる範囲だけでは下の領域
 * （吹き出しと答え待ちの箱）が1枚に入らない。
 * phone は件の名前で選んだ件だけ撮る（全件に足すと撮る枚数が1.5倍になる）。
 */
const SIZES = [
  { name: "wide", width: 1400, height: 900, fullPage: false },
  { name: "narrow", width: 720, height: 900, fullPage: true },
  { name: "phone", width: 390, height: 844, fullPage: true },
] as const

export type CatalogSize = (typeof SIZES)[number]

/**
 * 広いビューポートだけで撮る件。狭いビューポートは選択肢が角丸のボタンの縦並びで preview の面が出ない。
 * `report-question-mixed` は、狭いビューポートでは選択肢が label でなくなり、同じ手順で答えられない。
 * `turn-headings`・`turn-running-report` は、狭いビューポートではやり取りの列を出さず、小節の行とラベルが撮れない。
 */
const WIDE_ONLY_NAMES: ReadonlySet<string> = new Set([
  "report-question-mixed",
  "turn-headings",
  "turn-running-report",
  "question-preview-image",
  "question-preview-image-missing",
])

const PHONE_NAMES: ReadonlySet<string> = new Set([
  "diary-book",
  "diary-book-toc",
  "diary-book-replied",
])

export function sizesOf(entry: CatalogEntry): readonly CatalogSize[] {
  if (WIDE_ONLY_NAMES.has(entry.name)) {
    return SIZES.filter((size) => size.name === "wide")
  }
  return PHONE_NAMES.has(entry.name) ? SIZES : SIZES.filter((size) => size.name !== "phone")
}
