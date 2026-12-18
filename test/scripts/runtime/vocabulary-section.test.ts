import { describe, expect, it } from "vitest"

import {
  speechCountSection,
  speechRejectionSection,
  vocabularySection,
} from "../../../scripts/runtime/vocabulary-section.ts"

const counted = (wagoVerbCount: number, sahenCount: number) => ({ wagoVerbCount, sahenCount })

const tablesOf = (section: string): readonly [string, string] => {
  const [spellings = "", weekly = ""] = section.split("\n\n")
  return [spellings, weekly]
}

describe("語彙の集計", () => {
  it("綴りは出た行の数で数え、多い順・同数は綴りの順に並べ、見出しに綴りを記録した行の数を出す", () => {
    const [spellings] = tablesOf(
      vocabularySection(
        [],
        [
          { plainWordSpellings: ["有界な自律", "再演"] },
          { plainWordSpellings: ["再演"] },
          { plainWordSpellings: ["傍注"] },
          {},
        ],
      ),
    )

    expect(spellings.split("\n")).toEqual([
      expect.stringContaining("差し戻しと counted の3行のうち"),
      expect.stringMatching(/^\s+再演\s+2$/),
      expect.stringMatching(/^\s+傍注\s+1$/),
      expect.stringMatching(/^\s+有界な自律\s+1$/),
    ])
  })

  it("計測の段階の項目名は受け付けの行で数え、差し戻しの段階の綴りと別の表に出し、欄の無い旧い行は分母に入れない", () => {
    const section = vocabularySection(
      [
        { at: "2026-12-07T09:00:00+09:00", measuredWordSpellings: ["確かめる", "札"] },
        { at: "2026-12-07T10:00:00+09:00", measuredWordSpellings: ["確かめる"] },
        { at: "2026-12-07T11:00:00+09:00", measuredWordSpellings: [] },
        { at: "2026-12-07T12:00:00+09:00" },
      ],
      [{ plainWordSpellings: ["再演"] }],
    )
    const [rejected = "", , measured = ""] = section.split("\n\n")

    expect(rejected).toContain("差し戻しの段階の綴り")
    expect(rejected).not.toContain("確かめる")
    expect(measured.split("\n")).toEqual([
      expect.stringContaining(
        "計測の段階の項目名 × 検出した行の数（綴りを記録した受け付けの3行のうち",
      ),
      expect.stringMatching(/^\s+確かめる\s+2$/),
      expect.stringMatching(/^\s+札\s+1$/),
    ])
  })

  it("綴りを記録した行が無ければ該当なしと出す", () => {
    const [spellings] = tablesOf(vocabularySection([], [{}, {}]))

    expect(spellings).toContain("該当なし（綴りを記録した行が無い）")
  })

  it("述語の数の欄が無い旧い版の行が混ざっても落ちず、分母に入らない", () => {
    const [, weekly] = tablesOf(
      vocabularySection(
        [
          { at: "2026-11-30T10:00:00+09:00", predicateCounts: counted(3, 1) },
          { at: "2026-11-30T11:00:00+09:00" },
        ],
        [],
      ),
    )

    expect(weekly).toContain("述語の数を記録した1件のうち")
    expect(weekly).toMatch(/2026-11-30 の週\s+1件\s+和語の動詞\s+3\s+サ変\s+1\s+和語率\s+75\.0%/)
  })

  it("日曜の行と翌月曜の行は別の週に分かれ、週は古い順に並ぶ", () => {
    const [, weekly] = tablesOf(
      vocabularySection(
        [
          { at: "2026-12-07T09:00:00+09:00", predicateCounts: counted(1, 1) },
          { at: "2026-12-06T23:00:00+09:00", predicateCounts: counted(1, 0) },
        ],
        [],
      ),
    )
    const lines = weekly.split("\n").slice(1)

    expect(lines).toEqual([
      expect.stringMatching(
        /^\s+2026-11-30 の週\s+1件\s+和語の動詞\s+1\s+サ変\s+0\s+和語率\s+100\.0%$/,
      ),
      expect.stringMatching(
        /^\s+2026-12-07 の週\s+1件\s+和語の動詞\s+1\s+サ変\s+1\s+和語率\s+50\.0%$/,
      ),
    ])
  })

  it("週の率は行ごとの率の平均ではなく、週の合計の比", () => {
    const [, weekly] = tablesOf(
      vocabularySection(
        [
          { at: "2026-12-01T09:00:00+09:00", predicateCounts: counted(1, 0) },
          { at: "2026-12-02T09:00:00Z", predicateCounts: counted(1, 3) },
        ],
        [],
      ),
    )

    expect(weekly).toMatch(/2026-11-30 の週\s+2件\s+和語の動詞\s+2\s+サ変\s+3\s+和語率\s+40\.0%/)
    expect(weekly).not.toContain("62.5%")
  })

  it("和語の動詞もサ変も無い週は率を該当なしと出し、述語の数を記録した行が無ければ表ごと該当なし", () => {
    const [, zeroWeek] = tablesOf(
      vocabularySection([{ at: "2026-12-01T09:00:00+09:00", predicateCounts: counted(0, 0) }], []),
    )
    const [, none] = tablesOf(vocabularySection([{ at: "2026-12-01T09:00:00+09:00" }], []))

    expect(zeroWeek).toMatch(
      /2026-11-30 の週\s+1件\s+和語の動詞\s+0\s+サ変\s+0\s+和語率\s+該当なし/,
    )
    expect(none).toContain("該当なし（述語の数を記録した行が無い）")
  })
})

describe("セリフの語彙の差し戻しの集計", () => {
  const speechRow = (reason: string, plainWordSpellings?: readonly string[]) => ({
    v: 32,
    kind: "speech-rejected" as const,
    at: "2026-12-07T09:00:00+09:00",
    reason,
    ...(plainWordSpellings === undefined ? {} : { plainWordSpellings: [...plainWordSpellings] }),
  })

  it("回数を理由別に数え、0件の理由も出し、綴りはセリフの差し戻しの行だけで別の表に数える", () => {
    const [reasons, spellings] = speechRejectionSection([
      speechRow("plain-word", ["再演"]),
      speechRow("plain-word", ["再演", "傍注"]),
      speechRow("foreign-kanji"),
    ]).split("\n\n")

    expect(reasons?.split("\n")).toEqual([
      expect.stringContaining("語彙の差し戻し3回に対する"),
      expect.stringMatching(/^\s+field-name-in-speech\s+0\s+0\.0%$/),
      expect.stringMatching(/^\s+foreign-kanji\s+1\s+33\.3%$/),
      expect.stringMatching(/^\s+plain-word\s+2\s+66\.7%$/),
    ])
    expect(spellings?.split("\n")).toEqual([
      expect.stringContaining("セリフの差し戻しの2行のうち"),
      expect.stringMatching(/^\s+再演\s+2$/),
      expect.stringMatching(/^\s+傍注\s+1$/),
    ])
  })

  it("記録が無い期間も3つの理由を0件で出し、綴りは該当なしと出す", () => {
    const [reasons, spellings] = speechRejectionSection([]).split("\n\n")

    expect(reasons?.split("\n").slice(1)).toEqual([
      expect.stringMatching(/^\s+field-name-in-speech\s+0\s+0\.0%$/),
      expect.stringMatching(/^\s+foreign-kanji\s+0\s+0\.0%$/),
      expect.stringMatching(/^\s+plain-word\s+0\s+0\.0%$/),
    ])
    expect(spellings).toContain("（セリフの差し戻しの行）: 該当なし（綴りを記録した行が無い）")
  })
})

describe("セリフの計測の段階の集計", () => {
  const speechCountRow = (measuredWordSpellings: readonly string[]) => ({
    v: 33,
    kind: "speech-counted" as const,
    measuredWordSpellings: [...measuredWordSpellings],
  })

  it("計測の段階の項目名を、セリフの計測の行で数えて多い順に並べる", () => {
    expect(
      speechCountSection([speechCountRow(["札", "確かめる"]), speechCountRow(["札"])]).split("\n"),
    ).toEqual([
      expect.stringContaining(
        "計測の段階の項目名 × 検出した行の数（綴りを記録したセリフの計測の2行のうち",
      ),
      expect.stringMatching(/^\s+札\s+2$/),
      expect.stringMatching(/^\s+確かめる\s+1$/),
    ])
  })

  it("記録が無い期間は該当なしと出す", () => {
    expect(speechCountSection([])).toContain(
      "（セリフの計測の行）: 該当なし（綴りを記録した行が無い）",
    )
  })
})
