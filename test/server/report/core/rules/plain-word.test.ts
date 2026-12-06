import { expect, test } from "vitest"

import {
  PLAIN_WORDS,
  type PlainWord,
} from "../../../../../src/server/report/core/rules/plain-word.ts"
import {
  measuredWordSpellingsInSpeech,
  plainWordSpellingsInSpeech,
} from "../../../../../src/server/report/core/rules/prose/plain-word-find.ts"

const REJECTED_SPELLINGS = PLAIN_WORDS.filter((word) => word.stage === "reject").map(
  (word) => word.spelling,
)

test("項目名（綴り）は、表の中で一意", () => {
  const spellings = PLAIN_WORDS.map((word) => word.spelling)

  expect(spellings.filter((spelling, index) => spellings.indexOf(spelling) !== index)).toEqual([])
})

test("言い換え先は、元の綴りを含まない（含むと言い換えた本文がまた差し戻される）", () => {
  expect(PLAIN_WORDS.filter((word) => word.replacement.includes(word.spelling))).toEqual([])
})

test("言い換え先は、差し戻しの段階の綴りにも計測の段階の語にも当たらない", () => {
  expect(
    PLAIN_WORDS.filter(
      (word) =>
        plainWordSpellingsInSpeech(word.replacement).length > 0 ||
        measuredWordSpellingsInSpeech(word.replacement).length > 0,
    ).map((word) => word.replacement),
  ).toEqual([])
})

test("差し戻しの段階には、単独の綴り・別の意味の語は登録せず、複合語の綴りで登録する", () => {
  for (const spelling of [
    "面",
    "葉",
    "棚",
    "札",
    "塊",
    "塊の種類",
    "塊の欄",
    "柱",
    "包み",
    "題の包み",
    "柱の口",
    "窓幅の柱",
    "目録",
    "合図",
    "口",
    "の口",
    "入口",
    "出口",
    "窓口",
    "口調",
    "閉じた口",
    "開いた口",
    "読む口",
    "使う口",
    "書き口",
    "読み口",
    "受け口",
    "差し込み口",
    "紙",
    "器",
    "舞台",
    "見本",
    "帯",
    "見本帳",
    "着手の印",
    "送り出し",
    "脇の話",
  ]) {
    expect(REJECTED_SPELLINGS).not.toContain(spelling)
  }
  expect(REJECTED_SPELLINGS).toContain("台本")
  for (const kept of ["合図の行", "合図にする", "合図を鍵に", "合図した", "合図する"]) {
    expect(REJECTED_SPELLINGS.filter((spelling) => kept.includes(spelling))).toEqual([])
  }
})

test("1〜2字の12語は、単語分割で照合する計測の段階の語として登録する", () => {
  expect(
    PLAIN_WORDS.filter((word: PlainWord) => word.match === "word").map((word) => [
      word.spelling,
      word.stage,
    ]),
  ).toEqual(
    ["塊", "札", "帯", "面", "葉", "段", "棚", "柱", "包み", "口", "合図", "箱"].map((spelling) => [
      spelling,
      "count",
    ]),
  )
})

test("和語の動詞の44語幹は、語幹の正規表現で照合する計測の段階の語として登録する", () => {
  const stems = PLAIN_WORDS.filter((word: PlainWord) => word.match === "stem")

  expect(stems).toHaveLength(44)
  expect(stems.filter((word) => word.stage !== "count" || word.kind !== "wago-verb")).toEqual([])
})

test("節・画は前後が漢字のときを除く一字の綴りで登録し、節の複合語も残す", () => {
  const standalones = PLAIN_WORDS.filter((word: PlainWord) => word.match === "standalone").map(
    (word) => word.spelling,
  )
  expect(standalones).toEqual(["画", "節"])
  expect(REJECTED_SPELLINGS).toEqual(
    expect.arrayContaining(["レポートの節", "見出しの無い節", "節の塊", "節が2つ以上"]),
  )
})

test.each([
  ["節の塊", "セクションの部品"],
  ["失敗の塊", "失敗の表示"],
  ["包みが無い", "ラッパー部品が無い"],
  ["余白の柱", "欄外注の列"],
  ["包み hook", "ラッパー hook"],
  ["目録の1行", "タスク見出し行"],
  ["合図が届", "通知が届"],
  ["押す口", "ボタン"],
  ["草稿の紙", "草稿のレポート"],
  ["脇の話の欄", "補足メッセージの欄"],
])("「%s」は「%s」に言い換える", (spelling, replacement) => {
  expect(PLAIN_WORDS.find((word) => word.spelling === spelling)?.replacement).toBe(replacement)
})

test("同じ段階の中で、長い綴りが、それを含む短い綴りより先に並んでいる", () => {
  expect(
    PLAIN_WORDS.filter((word, index) =>
      PLAIN_WORDS.slice(0, index).some(
        (earlier) => earlier.stage === word.stage && word.spelling.includes(earlier.spelling),
      ),
    ),
  ).toEqual([])
})
