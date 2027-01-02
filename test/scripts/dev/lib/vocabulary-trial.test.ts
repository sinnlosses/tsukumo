import { describe, expect, test } from "vitest"

import {
  measureTrialRun,
  parseTrialRun,
  reportTrialSystem,
  speechTrialSystem,
  summarizeTrial,
  trialSummaryLines,
  type TrialMeasure,
  type TrialRun,
} from "../../../../scripts/dev/lib/vocabulary-trial.ts"
import { VOCABULARY_RULE_PROMPT } from "../../../../src/server/system-prompt/core/vocabulary-rule.ts"

const PERSONA = "架空のペルソナ。語尾は架空のもの。"
const CUSTOM_RULE = "## 架空の語彙の規則\n\n架空の条。"

const run: TrialRun = {
  target: "report",
  condition: "none",
  topic: "fake-topic",
  material: "wago",
  model: "fake-model",
  systemDigest: "0123456789abcdef",
  seconds: 12,
  output: { kind: "written", text: "架空の出力" },
}

describe("reportTrialSystem", () => {
  test("規則なしは語彙の規則を含まず、本番と任意はそれぞれの文面を末尾に含む", () => {
    expect(reportTrialSystem({ id: "none" })).not.toContain(VOCABULARY_RULE_PROMPT)
    expect(reportTrialSystem({ id: "production" }).endsWith(VOCABULARY_RULE_PROMPT)).toBe(true)

    const custom = reportTrialSystem({ id: "custom", rule: CUSTOM_RULE })

    expect(custom.endsWith(CUSTOM_RULE)).toBe(true)
    expect(custom).not.toContain(VOCABULARY_RULE_PROMPT)
  })
})

describe("speechTrialSystem", () => {
  test("本番は語彙の規則とペルソナを含み、規則なしは規則を含まない", () => {
    const production = speechTrialSystem({ id: "production" }, PERSONA)
    const none = speechTrialSystem({ id: "none" }, PERSONA)

    expect(production).toContain(VOCABULARY_RULE_PROMPT)
    expect(production).toContain(PERSONA)
    expect(none).not.toContain("## 語彙の規則（tsukumo）")
    expect(none).toContain(PERSONA)
  })

  test("任意は語彙の規則を任意の文面に置き換える", () => {
    const custom = speechTrialSystem({ id: "custom", rule: CUSTOM_RULE }, PERSONA)

    expect(custom).toContain(CUSTOM_RULE)
    expect(custom).not.toContain(VOCABULARY_RULE_PROMPT)
  })

  test("ペルソナが語彙の規則を写していて規則が2回入るなら投げる", () => {
    expect(() => speechTrialSystem({ id: "none" }, VOCABULARY_RULE_PROMPT)).toThrow("2 回")
  })
})

describe("parseTrialRun", () => {
  test("形の合う1件はそのまま読む", () => {
    expect(parseTrialRun(run, "a.json")).toEqual(run)
  })

  test("欠けた欄と未知の対象は、読んだファイルの名前を添えて投げる", () => {
    const { systemDigest: _systemDigest, ...withoutDigest } = run

    expect(() => parseTrialRun(withoutDigest, "missing.json")).toThrow("missing.json")
    expect(() => parseTrialRun({ ...run, target: "diary" }, "unknown.json")).toThrow("unknown.json")
  })
})

describe("measureTrialRun（レポート）", () => {
  const written = (text: string): TrialRun => ({ ...run, output: { kind: "written", text } })
  const components = [
    {
      id: "root",
      component: "Report",
      conclusion: ["架空の設定を直した。", "原因は架空の値である。"],
      closing: { text: "架空の締め。", expression: "default" },
      children: ["s1"],
    },
    { id: "s1", component: "Section", heading: "架空の見出し", children: ["p1"] },
    { id: "p1", component: "Paragraph", text: "架空の値を確認した。" },
  ]

  test("差し戻しの出力も部品を取り出せれば、本番の関数で述語・語彙表・「である」・字数を測る", () => {
    const measure = measureTrialRun(written(JSON.stringify(components)))

    expect(measure).toMatchObject({
      kind: "measured",
      verdicts: ["rejected:missing-sessionRemaining+missing-waitingLine+missing-turnTitle"],
      metric: {
        wagoVerbCount: 1,
        sahenCount: 1,
        detectedSpellings: ["直す"],
        dearuCount: 1,
        reportLengths: { firstSentenceChars: 9, headingMaxChars: 6 },
      },
    })
    expect(measure.kind === "measured" && measure.metric.contrastLines).toEqual([
      "架空の設定を直した。原因は架空の値である。",
      "見出し: 架空の見出し",
    ])
  })

  test("書き手の失敗は error、部品を取り出せない出力は unreadable で、どちらも測らない", () => {
    expect(
      measureTrialRun({ ...run, output: { kind: "failed", error: "架空の失敗" } }),
    ).toMatchObject({ kind: "unmeasured", verdicts: ["error"] })
    expect(measureTrialRun(written("配列ではない"))).toMatchObject({
      kind: "unmeasured",
      verdicts: ["unreadable"],
    })
  })
})

describe("measureTrialRun（セリフ）", () => {
  const speech = (text: string): TrialRun => ({
    ...run,
    target: "speech",
    output: { kind: "written", text },
  })

  test("配列のセリフを1文ずつ判定し、出力全体の述語と語彙表と「である」を測る", () => {
    const lines = ["架空の設定を直すね。", "架空の再演で確認した。", "架空の待機である。"]

    expect(measureTrialRun(speech(`前置き\n${JSON.stringify(lines)}`))).toMatchObject({
      kind: "measured",
      verdicts: ["accepted", "rejected:plain-word", "accepted"],
      metric: {
        wagoVerbCount: 1,
        sahenCount: 1,
        detectedSpellings: ["直す", "再演"],
        dearuCount: 1,
        contrastLines: [
          "場面1: 架空の設定を直すね。",
          "場面2: 架空の再演で確認した。",
          "場面3: 架空の待機である。",
        ],
      },
    })
  })

  test("文字列の配列を取り出せない出力は unreadable", () => {
    expect(measureTrialRun(speech('[{"text": "架空"}]'))).toMatchObject({
      kind: "unmeasured",
      verdicts: ["unreadable"],
    })
  })
})

describe("summarizeTrial と trialSummaryLines", () => {
  const measured = (
    overrides: Partial<TrialRun>,
    metric: Partial<Extract<TrialMeasure, { kind: "measured" }>["metric"]>,
    verdicts: readonly string[],
  ): TrialMeasure => ({
    kind: "measured",
    run: { ...run, ...overrides },
    verdicts,
    metric: {
      wagoVerbCount: 0,
      sahenCount: 0,
      detectedSpellings: [],
      dearuCount: 0,
      contrastLines: [],
      ...metric,
    },
  })
  const measures: readonly TrialMeasure[] = [
    measured(
      {},
      {
        wagoVerbCount: 9,
        sahenCount: 1,
        detectedSpellings: ["直す", "札"],
        dearuCount: 1,
        reportLengths: { firstSentenceChars: 52, headingMaxChars: 12 },
      },
      ["rejected:missing-sessionRemaining"],
    ),
    measured(
      { material: "neutral" },
      {
        wagoVerbCount: 1,
        sahenCount: 3,
        reportLengths: { firstSentenceChars: 30, headingMaxChars: 18 },
      },
      ["accepted"],
    ),
    { kind: "unmeasured", run: { ...run, material: "neutral" }, verdicts: ["error"] },
    measured({ target: "speech", condition: "production" }, { sahenCount: 4 }, [
      "accepted",
      "accepted",
      "rejected:plain-word",
    ]),
  ]

  test("対象 × 材料 × 条件と、材料の合計の行に数を足し合わせる", () => {
    const rows = summarizeTrial(measures)

    expect(rows.map((row) => `${row.target}/${row.material}/${row.condition}`)).toEqual([
      "report/wago/none",
      "report/neutral/none",
      "report/all/none",
      "speech/wago/production",
      "speech/all/production",
    ])
    expect(rows[2]).toEqual({
      target: "report",
      material: "all",
      condition: "none",
      outputs: 3,
      verdictCounts: { "rejected:missing-sessionRemaining": 1, accepted: 1, error: 1 },
      measured: 2,
      wagoVerbCount: 10,
      sahenCount: 4,
      detectedCount: 2,
      dearuOutputs: 1,
      lengthExcess: { outputs: 1, firstSentenceMax: 52, headingMax: 18 },
    })
    expect(rows[3]?.verdictCounts).toEqual({ accepted: 2, "rejected:plain-word": 1 })
    expect(rows[3]?.lengthExcess).toBeUndefined()
  })

  test("述語の和語率は整形のときに出し、述語が0件なら「-」、セリフの上限の超過は「-」", () => {
    const lines = trialSummaryLines(
      summarizeTrial([
        ...measures,
        measured({ target: "speech", material: "neutral", condition: "none" }, {}, ["accepted"]),
      ]),
    )
    const cellsOf = (prefix: string): readonly string[] =>
      lines.find((line) => line.startsWith(prefix))?.split("\t") ?? []

    expect(lines[0]?.split("\t")).toContain("述語の和語率")
    expect(cellsOf("report\tall\tnone")[8]).toBe("71.4%")
    expect(cellsOf("speech\tneutral\tnone")[8]).toBe("-")
    expect(cellsOf("speech\twago\tproduction")[10]).toBe("-")
    expect(cellsOf("report\twago\tnone")[10]).toBe("1（1文目の最大 52/50・見出しの最大 12/30）")
  })
})
