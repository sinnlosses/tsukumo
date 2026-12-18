import { describe, expect, it } from "vitest"

import { vocabularyMaterialLines } from "../../../scripts/runtime/vocabulary-material-section.ts"
import { PLAIN_WORDS } from "../../../src/server/report/core/rules/plain-word.ts"

type Input = Parameters<typeof vocabularyMaterialLines>[0]

const COUNT_WORDS = PLAIN_WORDS.filter((word) => word.stage === "count").map(
  (word) => word.spelling,
)
const REJECT_WORDS = PLAIN_WORDS.filter((word) => word.stage === "reject").map(
  (word) => word.spelling,
)

const AT = "2026-12-07T09:00:00+09:00"

const MEASURED_PROPOSAL = "差し戻しの段階への変更の検討"
const REJECTED_PROPOSAL = "言い換え先と上流の文面の見直し"

const material = (input: Partial<Input>) =>
  vocabularyMaterialLines({
    days: 28,
    startDate: "2026-11-10",
    endDate: "2026-12-07",
    accepted: [],
    rejected: [],
    speechRejected: [],
    speechCounted: [],
    unlistedUserWordCount: 0,
    ...input,
  })

const acceptedRow = (measuredWordSpellings?: readonly string[], at = AT) => ({
  at,
  ...(measuredWordSpellings === undefined
    ? {}
    : { measuredWordSpellings: [...measuredWordSpellings] }),
})

const rejectedRow = (
  reasons: readonly string[],
  plainWordSpellings: readonly string[] = [],
  at = AT,
) => ({ at, reasons: [...reasons], plainWordSpellings: [...plainWordSpellings] })

const linesOf = (lines: readonly string[], head: string) =>
  lines.filter((line) => line.startsWith(`${head}\t`))

const wordAt = (words: readonly string[], index: number): string => {
  const word = words[index]
  if (word === undefined) {
    throw new Error(`語彙表の語が ${String(index + 1)} 語に足りない`)
  }
  return word
}

describe("語彙の集計の材料", () => {
  it("計測の段階の語を、行ごとに一意にして多い順、同数は綴りの順に並べる", () => {
    const top = wordAt(COUNT_WORDS, 0)
    const tied = [wordAt(COUNT_WORDS, 1), wordAt(COUNT_WORDS, 2)]
    const [tiedFirst = "", tiedSecond = ""] = tied.toSorted()

    const lines = material({
      accepted: [
        acceptedRow([top, top, tiedSecond]),
        acceptedRow([top, tiedFirst]),
        acceptedRow([top]),
        acceptedRow([tiedSecond]),
      ],
      speechCounted: [{ measuredWordSpellings: [tiedFirst] }],
    })

    expect(linesOf(lines, "MEASURED")).toEqual([
      `MEASURED\t${top}\t3`,
      `MEASURED\t${tiedFirst}\t2`,
      `MEASURED\t${tiedSecond}\t2`,
    ])
  })

  it("計測の段階の語は上位10件で切れる", () => {
    const words = COUNT_WORDS.slice(0, 11)

    const lines = material({
      accepted: words.map((_, row) => acceptedRow(words.slice(row))),
    })
    const measured = linesOf(lines, "MEASURED")

    expect(measured).toHaveLength(10)
    expect(measured[0]).toBe(`MEASURED\t${wordAt(words, 10)}\t11`)
    expect(measured.at(-1)).toBe(`MEASURED\t${wordAt(words, 1)}\t2`)
  })

  it("差し戻しの段階の語を、差し戻しの行とセリフの差し戻しの行で数える", () => {
    const word = wordAt(REJECT_WORDS, 0)

    const lines = material({
      rejected: [rejectedRow(["plain-word"], [word]), rejectedRow(["plain-word"], [word, word])],
      speechRejected: [{ at: AT, plainWordSpellings: [word] }, { at: AT }],
    })

    expect(linesOf(lines, "REJECTED")).toEqual([`REJECTED\t${word}\t3`])
  })

  it("出どころと今の段階が違う検出は数えない", () => {
    const countWord = wordAt(COUNT_WORDS, 0)
    const rejectWord = wordAt(REJECT_WORDS, 0)

    const lines = material({
      accepted: [acceptedRow([rejectWord])],
      speechCounted: [{ measuredWordSpellings: [rejectWord] }],
      rejected: [rejectedRow(["plain-word"], [countWord])],
      speechRejected: [{ at: AT, plainWordSpellings: [countWord] }],
    })

    expect(linesOf(lines, "MEASURED")).toEqual([])
    expect(linesOf(lines, "REJECTED")).toEqual([])
    expect(lines).toEqual(expect.arrayContaining(["EMPTY\tMEASURED", "EMPTY\tREJECTED"]))
  })

  it("候補は10回以上の語の上位5件で、9回の語は出ない", () => {
    const measuredBelow = wordAt(COUNT_WORDS, 0)
    const measuredAt = wordAt(COUNT_WORDS, 1)
    const rejectWords = REJECT_WORDS.slice(0, 6)

    const lines = material({
      accepted: Array.from({ length: 10 }, (_, row) =>
        acceptedRow(row < 9 ? [measuredBelow, measuredAt] : [measuredAt]),
      ),
      rejected: Array.from({ length: 15 }, (_, row) =>
        rejectedRow(["plain-word"], rejectWords.slice(Math.max(0, row - 9))),
      ),
    })

    expect(linesOf(lines, "CANDIDATE")).toEqual([
      `CANDIDATE\tmeasured\t${measuredAt}\t10\t${MEASURED_PROPOSAL}`,
      `CANDIDATE\trejected\t${wordAt(rejectWords, 5)}\t15\t${REJECTED_PROPOSAL}`,
      `CANDIDATE\trejected\t${wordAt(rejectWords, 4)}\t14\t${REJECTED_PROPOSAL}`,
      `CANDIDATE\trejected\t${wordAt(rejectWords, 3)}\t13\t${REJECTED_PROPOSAL}`,
      `CANDIDATE\trejected\t${wordAt(rejectWords, 2)}\t12\t${REJECTED_PROPOSAL}`,
      `CANDIDATE\trejected\t${wordAt(rejectWords, 1)}\t11\t${REJECTED_PROPOSAL}`,
    ])
  })

  describe("差し戻しの段階の語の週ごとの推移", () => {
    const WEEK_DATES = [
      "2026-11-16T09:00:00+09:00",
      "2026-11-23T09:00:00+09:00",
      "2026-11-30T09:00:00+09:00",
      "2026-12-07T09:00:00+09:00",
    ]
    const weeks = (word: string, counts: readonly number[]) =>
      counts.flatMap((count, week) =>
        Array.from({ length: count }, () =>
          rejectedRow(["plain-word"], [word], WEEK_DATES[week] ?? AT),
        ),
      )
    const weekly = (rejected: Input["rejected"], speechRejected: Input["speechRejected"] = []) =>
      material({ startDate: "2026-11-16", endDate: "2026-12-07", rejected, speechRejected })

    it("REJECTED_WEEK の行に、差し戻しの行とセリフの差し戻しの行の週ごとの回数を出す", () => {
      const word = wordAt(REJECT_WORDS, 0)

      const lines = weekly(weeks(word, [1, 0, 2, 0]), [
        { at: WEEK_DATES[1] ?? AT, plainWordSpellings: [word] },
      ])

      expect(linesOf(lines, "REJECTED_WEEK")).toEqual([`REJECTED_WEEK\t${word}\t1\t1\t2\t0`])
    })

    it("4週続けて減っていない語だけを、unreduced の候補に出す", () => {
      const flat = wordAt(REJECT_WORDS, 0)
      const rising = wordAt(REJECT_WORDS, 1)
      const falling = wordAt(REJECT_WORDS, 2)
      const gap = wordAt(REJECT_WORDS, 3)

      const lines = weekly([
        ...weeks(flat, [1, 1, 1, 1]),
        ...weeks(rising, [1, 1, 2, 3]),
        ...weeks(falling, [2, 3, 2, 2]),
        ...weeks(gap, [1, 0, 1, 1]),
      ])

      expect(linesOf(lines, "CANDIDATE").filter((row) => row.includes("unreduced"))).toEqual([
        `CANDIDATE\tunreduced\t${rising}\t3\t段を下げる語の選定`,
        `CANDIDATE\tunreduced\t${flat}\t1\t段を下げる語の選定`,
      ])
    })

    it("期間が4週に満たなければ unreduced の候補は出ない", () => {
      const lines = material({
        startDate: "2026-11-30",
        endDate: "2026-12-07",
        rejected: weeks(wordAt(REJECT_WORDS, 0), [0, 0, 1, 1]),
      })

      expect(lines.some((row) => row.includes("unreduced"))).toBe(false)
    })
  })

  it("週は期間の頭の週から末尾の週まで記録の無い週も出し、日曜と翌月曜は別の週に分ける", () => {
    const lines = material({
      startDate: "2026-11-15",
      endDate: "2026-12-07",
      accepted: [
        {
          at: "2026-12-06T23:00:00+09:00",
          predicateCounts: { wagoVerbCount: 1, sahenCount: 0 },
        },
        { at: "2026-12-07T09:00:00+09:00", predicateCounts: { wagoVerbCount: 1, sahenCount: 1 } },
      ],
      rejected: [rejectedRow(["plain-word"], [], "2026-12-06T22:00:00+09:00")],
    })

    expect(linesOf(lines, "WEEK")).toEqual([
      "WEEK\t2026-11-09\t0\t-\t-\t-\t0",
      "WEEK\t2026-11-16\t0\t-\t-\t-\t0",
      "WEEK\t2026-11-23\t0\t-\t-\t-\t0",
      "WEEK\t2026-11-30\t2\t1\t0\t100.0%\t1",
      "WEEK\t2026-12-07\t1\t1\t1\t50.0%\t0",
    ])
  })

  it("述語の数の欄が無い行は呼び出しにだけ数え、欄のある行が無い週と和語の動詞もサ変も無い週は値なし", () => {
    const week = (accepted: Input["accepted"]) =>
      linesOf(material({ startDate: "2026-12-07", endDate: "2026-12-07", accepted }), "WEEK")

    expect(week([acceptedRow(), acceptedRow()])).toEqual(["WEEK\t2026-12-07\t2\t-\t-\t-\t0"])
    expect(
      week([{ at: AT, predicateCounts: { wagoVerbCount: 3, sahenCount: 1 } }, acceptedRow()]),
    ).toEqual(["WEEK\t2026-12-07\t2\t3\t1\t75.0%\t0"])
    expect(week([{ at: AT, predicateCounts: { wagoVerbCount: 0, sahenCount: 0 } }])).toEqual([
      "WEEK\t2026-12-07\t1\t0\t0\t-\t0",
    ])
  })

  it("語彙が理由の差し戻しは、理由に plain-word を含む差し戻しの行の数を週ごとに出す", () => {
    const lines = material({
      startDate: "2026-11-30",
      endDate: "2026-12-07",
      rejected: [
        rejectedRow(["plain-word"], [], "2026-12-01T09:00:00+09:00"),
        rejectedRow(["plain-word", "foreign-kanji"], [], "2026-12-02T09:00:00+09:00"),
        rejectedRow(["foreign-kanji"], [], "2026-12-03T09:00:00+09:00"),
        rejectedRow(["plain-word"], [], "2026-12-07T09:00:00+09:00"),
      ],
      speechRejected: [{ at: AT, plainWordSpellings: [] }],
    })

    expect(linesOf(lines, "WEEK")).toEqual([
      "WEEK\t2026-11-30\t3\t-\t-\t-\t2",
      "WEEK\t2026-12-07\t1\t-\t-\t-\t1",
    ])
  })

  it("語が無ければ先頭語ごとに EMPTY を出し、記録の行が1つも無ければ EMPTY PERIOD の1行だけ", () => {
    expect(
      material({ startDate: "2026-12-07", endDate: "2026-12-07", accepted: [acceptedRow()] }),
    ).toEqual([
      "PERIOD\t28d\t2026-12-07\t2026-12-07",
      "EMPTY\tMEASURED",
      "EMPTY\tREJECTED",
      "USER\t0\t0",
      "WEEK\t2026-12-07\t1\t-\t-\t-\t0",
      "EMPTY\tCANDIDATE",
    ])
    expect(material({})).toEqual(["EMPTY\tPERIOD"])
  })
})

describe("語彙の集計の材料の、利用者が登録した語", () => {
  const userWords = ["ぴよぴよ語", "もにょ綴り"]
  const countWord = wordAt(COUNT_WORDS, 0)

  const withUserWords = (unlistedUserWordCount: number) =>
    material({
      accepted: [
        acceptedRow([wordAt(userWords, 0), wordAt(userWords, 0), countWord]),
        acceptedRow([wordAt(userWords, 0)]),
      ],
      speechCounted: [{ measuredWordSpellings: [...userWords] }],
      unlistedUserWordCount,
    })

  it("語数と、行ごとに一意にした検出数の合計だけを出し、語そのものはどの行にも出さない", () => {
    const lines = withUserWords(2)

    expect(PLAIN_WORDS.filter((word) => userWords.includes(word.spelling))).toEqual([])
    expect(linesOf(lines, "USER")).toEqual(["USER\t2\t4"])
    expect(linesOf(lines, "MEASURED")).toEqual([`MEASURED\t${countWord}\t1`])
    for (const word of userWords) {
      expect(lines.filter((line) => line.includes(word))).toEqual([])
    }
  })

  it("語数が1以上なら user の候補を語数だけの1行で出し、0 なら出さない", () => {
    expect(linesOf(withUserWords(2), "CANDIDATE")).toEqual([
      "CANDIDATE\tuser\t2\t語彙プロファイルへの反映の確認",
    ])
    expect(withUserWords(2)).not.toContain("EMPTY\tCANDIDATE")
    expect(linesOf(withUserWords(0), "CANDIDATE")).toEqual([])
    expect(withUserWords(0)).toContain("EMPTY\tCANDIDATE")
  })
})
