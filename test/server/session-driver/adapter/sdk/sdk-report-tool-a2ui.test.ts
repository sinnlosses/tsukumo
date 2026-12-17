// `report` を A2UI の部品の一覧で受ける版（`a2ui`）を、モデルが見るのと同じ `tools/list` / `tools/call` で確かめる。

import { omit } from "remeda"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { REPORT_TOOL_DESCRIPTION } from "../../../../../src/server/report/core/prompt/report-tool.ts"
import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import {
  type CallReview,
  createCallReview,
} from "../../../../../src/server/session-driver/core/call-review.ts"
import { toSessionEvents } from "../../../../../src/server/session-driver/core/message/sdk-message.ts"
import { REPORT_COMPONENT_SCHEMAS } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import type { ReportCalledEvent } from "../../../../../src/shared/session/session-event.ts"
import { callTool, mcpRequest } from "../../../../fixture/mcp-server.ts"
import { assistantMessage, REPORT_TOOL_FULL_NAME } from "../../../../fixture/sdk-message.ts"
import {
  CLOSING,
  REMAINING,
  SESSION_SUMMARY,
  TOOL_EXPRESSIONS,
  WAITING_LINE,
  WORK_MODE,
  workServer,
} from "../../../../fixture/sdk-tool.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const ROOT = {
  id: "root",
  component: "Report",
  conclusion: ["架空の結論。"],
  figureNone: "short-answer",
  closing: CLOSING,
  waitingLine: WAITING_LINE,
  sessionSummary: SESSION_SUMMARY,
  sessionRemaining: REMAINING,
  children: ["sec"],
}

const paragraph = (id: string, text: string) => ({ id, component: "Paragraph", text })

const picture = (id: string) => ({
  id,
  component: "Picture",
  path: "shots/架空の画面.png",
  caption: "架空の画面が見える。",
})

/** 推奨の印つきの 2 案と、観点 1 行の選択肢の比較。`values` は観点の値の並び。 */
const optionCompare = (id: string, values: readonly string[]) => ({
  id,
  component: "OptionCompare",
  title: "架空の保存先の2案",
  options: [
    { name: "架空の案A", summary: "架空の要旨", verdict: "recommend" },
    { name: "架空の案B", summary: "架空の要旨" },
  ],
  criteria: [{ name: "架空の観点", values }],
})

/** 正しい一覧。節 1 つに地の文 1 つ。 */
const VALID = [
  ROOT,
  { id: "sec", component: "Section", heading: "架空のセクション", children: ["p"] },
  paragraph("p", "架空の本文。"),
]

/** 3 つ目の部品（`Section`）の子に `Section` を置いた一覧。 */
const NESTED = [
  ROOT,
  paragraph("p", "架空の本文。"),
  { id: "sec", component: "Section", heading: "架空のセクション", children: ["inner"] },
  { id: "inner", component: "Section", heading: "架空の内側", children: ["p"] },
]

/** 本物の駆動と同じ並び（変換 → handler → 結果）で、1 つのセッションに `report` を呼んでいく口。 */
function session() {
  const inner = createCallReview()
  const drafts: ReportDraft[] = []
  const review: CallReview = {
    ...inner,
    judgeReport: (draft) => {
      drafts.push(draft)
      return inner.judgeReport(draft)
    },
  }
  let count = 0
  return {
    drafts,
    call: async (components: readonly unknown[]) => {
      count += 1
      const toolUseId = `toolu_a${String(count)}`
      const input = { components }
      const converted = toSessionEvents(
        assistantMessage([{ type: "tool_use", id: toolUseId, name: REPORT_TOOL_FULL_NAME, input }]),
        ["default"],
      )
      const before = converted.flatMap((event) => review.pass(event))
      const reply = await callTool(workServer([], [], review, [], WORK_MODE), "report", input)
      const after = review.pass({
        kind: "tool-finished",
        toolUseId: checkedToolUseId(toolUseId),
        content: reply.text,
        isError: reply.isError,
      })
      const events = [...before, ...after]
      return {
        reply,
        drawn: events.find((event): event is ReportCalledEvent => event.kind === "report"),
        rejected: events.find((event) => event.kind === "report-rejected"),
        counted: events.find((event) => event.kind === "report-counted"),
      }
    },
  }
}

describe("a2ui の report の受理と差し戻し", () => {
  it("正しい一覧は結論の 1 文目で通し、ターンを閉じ、写した節を描く", async () => {
    const live = session()

    const { reply, drawn } = await live.call(VALID)

    expect(reply).toEqual({ text: "架空の結論。", isError: false, endsTurn: true })
    expect(reportOutline(staticOf(drawn?.components ?? [])).sections).toMatchObject([
      { heading: "架空のセクション", leaves: [{ component: "Paragraph", text: "架空の本文。" }] },
    ])
    expect(drawn?.components).toHaveLength(VALID.length)
  })

  it("式を持つ一覧は、判定には初期値で評価した静的な一覧を渡し、イベントには書いたままの一覧を載せる", async () => {
    const live = session()
    const written = { call: "format", args: { template: "合計 ${n * 2} 件" } }

    const { reply, drawn } = await live.call([
      ROOT,
      { id: "sec", component: "Section", heading: "架空のセクション", children: ["p", "sl"] },
      { id: "p", component: "Paragraph", text: written },
      {
        id: "sl",
        component: "ParameterSlider",
        name: "n",
        label: "件数",
        min: 0,
        max: 10,
        step: 1,
        initial: 3,
      },
    ])

    expect(reply.isError).toBe(false)
    expect(live.drafts[0]?.components.find((part) => part.id === "p")).toMatchObject({
      text: "合計 6 件",
    })
    expect(drawn?.components.find((part) => part.id === "p")).toMatchObject({ text: written })
  })

  it("Section の入れ子は判定より先に VALIDATION_FAILED と JSON Pointer で差し戻し、記録の理由と欄に残す", async () => {
    const live = session()

    const { reply, rejected } = await live.call(NESTED)

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('"code":"VALIDATION_FAILED"')
    expect(reply.text).toContain('"surfaceId":"report"')
    expect(reply.text).toContain('"path":"/components/2/children/0"')
    expect(reply.text).not.toContain("架空の内側")
    expect(live.drafts).toEqual([])
    expect(rejected).toMatchObject({
      reasons: ["tool-error", "a2ui-structure"],
      toolErrorFields: [{ field: "components.n.children.n", code: "nested-section" }],
    })
  })

  it("違反が辿れない部品だけなら差し戻さず、その部品を除いて判定・描画し、捨てたことを記録に残す", async () => {
    const live = session()

    const { reply, drawn, rejected, counted } = await live.call([
      ...VALID,
      paragraph("orphan", "架空の宙に浮いた本文。"),
    ])

    expect(reply.isError).toBe(false)
    expect(rejected).toBeUndefined()
    expect(live.drafts.at(-1)?.components.map((part) => part.id)).toEqual(["root", "sec", "p"])
    expect(drawn?.components.map((part) => part.id)).toEqual(["root", "sec", "p"])
    expect(counted).toMatchObject({ reasons: ["a2ui-unreferenced-dropped"] })
    expect(JSON.stringify(counted)).not.toContain("orphan")
  })

  it("辿れない部品に画像があれば捨てずに差し戻し、その部品を path で指して Report.figure か節に書くよう言う", async () => {
    const live = session()

    const { reply, rejected } = await live.call([...VALID, picture("shot")])

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('"path":"/components/3"')
    expect(reply.text).toContain("Report.figure")
    expect(live.drafts).toEqual([])
    expect(rejected).toMatchObject({
      reasons: ["tool-error", "a2ui-structure"],
      toolErrorFields: [{ field: "components.n", code: "unreferenced-image" }],
    })
  })

  it("同じターンで構造の差し戻しを使い切ったあとは、辿れない画像も捨てて通す", async () => {
    const live = session()
    const withShot = [...VALID, picture("shot")]

    await live.call(withShot)
    const second = await live.call(withShot)

    expect(second.reply.isError).toBe(false)
    expect(second.drawn?.components.map((part) => part.id)).toEqual(["root", "sec", "p"])
    expect(second.counted).toMatchObject({ reasons: ["a2ui-unreferenced-dropped"] })
  })

  it("辿れない部品にほかの構造の違反が混じれば、全部の違反を挙げて差し戻す", async () => {
    const live = session()

    const { reply, rejected } = await live.call([
      ...NESTED,
      paragraph("orphan", "架空の宙に浮いた本文。"),
    ])

    expect(reply.isError).toBe(true)
    expect(rejected).toMatchObject({
      toolErrorFields: [
        { field: "components.n.children.n", code: "nested-section" },
        { field: "components.n", code: "unreferenced-component" },
      ],
    })
    expect(live.drafts).toEqual([])
  })

  it("書き手の目録に無い BeforeAfter をツール経由で書くと、入力の検査で差し戻し、描かない", async () => {
    const live = session()
    const beforeAfter = {
      id: "ba",
      component: "BeforeAfter",
      before: { points: ["架空の前"] },
      after: { points: ["架空の後"] },
    }

    const { reply, drawn } = await live.call([
      ROOT,
      { id: "sec", component: "Section", heading: "架空のセクション", children: ["ba"] },
      beforeAfter,
    ])

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain("Input validation error")
    expect(drawn).toBeUndefined()
    expect(live.drafts).toEqual([])
  })

  it("セクションに置いた選択肢の比較は通り、観点の値の数が案と違えば入力の検査で差し戻す", async () => {
    const withOptionCompare = (values: readonly string[]) => [
      ROOT,
      { id: "sec", component: "Section", heading: "架空のセクション", children: ["oc"] },
      optionCompare("oc", values),
    ]

    const accepted = await session().call(withOptionCompare(["架空の値", "架空の値"]))
    const rejected = await session().call(withOptionCompare(["架空の値"]))

    expect(accepted.reply.isError).toBe(false)
    expect(accepted.drawn).toBeDefined()
    expect(rejected.reply.isError).toBe(true)
    expect(rejected.reply.text).toContain("Input validation error")
    expect(rejected.drawn).toBeUndefined()
  })

  it("図派の既定で、主役の欄に選択肢の比較を置いた一覧は通る", async () => {
    const { reply, drawn } = await session().call([
      { ...omit(ROOT, ["figureNone"]), figure: "oc" },
      ...VALID.slice(1),
      optionCompare("oc", ["架空の値", "架空の値"]),
    ])

    expect(reply.isError).toBe(false)
    expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
      { component: "OptionCompare", title: "架空の保存先の2案" },
    ])
  })

  it("主役の欄に決定の一覧を置いた一覧は通り、決定者が 3 値の外なら入力の検査で差し戻す", async () => {
    const withDecisions = (by: string) => [
      { ...omit(ROOT, ["figureNone"]), figure: "dc" },
      ...VALID.slice(1),
      {
        id: "dc",
        component: "Decisions",
        title: "架空の2つの論点",
        items: [
          { topic: "架空の論点1", decision: "架空の決定1", reason: "架空の理由1", by: "user" },
          { topic: "架空の論点2", decision: "架空の決定2", reason: "架空の理由2", by },
        ],
      },
    ]

    const accepted = await session().call(withDecisions("delegated"))
    const rejected = await session().call(withDecisions("team"))

    expect(accepted.reply.isError).toBe(false)
    expect(reportOutline(staticOf(accepted.drawn?.components ?? [])).figure).toMatchObject([
      { component: "Decisions", title: "架空の2つの論点" },
    ])
    expect(rejected.reply.isError).toBe(true)
    expect(rejected.reply.text).toContain("Input validation error")
    expect(rejected.drawn).toBeUndefined()
  })

  describe("主役の欄の確認済みの場面", () => {
    const scene = (label: string, width: number) => ({
      path: `shots/${label}.png`,
      label,
      width,
      status: "ok",
    })
    const withShots = (items: readonly unknown[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "sh" },
      ...VALID.slice(1),
      { id: "sh", component: "Shots", title: "架空の画面の 2 場面", items },
    ]

    it("2 場面の一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(
        withShots([scene("架空の広い幅", 1400), scene("架空の狭い幅", 390)]),
      )

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Shots", title: "架空の画面の 2 場面" },
      ])
    })

    it.each([
      ["場面が 1 件", [scene("架空の広い幅", 1400)]],
      [
        "幅の欠けた場面",
        [scene("架空の広い幅", 1400), omit(scene("架空の狭い幅", 390), ["width"])],
      ],
      [
        "結果の欠けた場面",
        [scene("架空の広い幅", 1400), omit(scene("架空の狭い幅", 390), ["status"])],
      ],
    ])("%s は入力の検査で差し戻す", async (_, items) => {
      const { reply, drawn } = await session().call(withShots(items))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の計測値の分布", () => {
    const withSamples = (values: readonly number[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "sa" },
      ...VALID.slice(1),
      {
        id: "sa",
        component: "Samples",
        title: "架空の計測",
        values,
        unit: "秒",
        label: "架空の待ち時間",
        target: { value: 1, label: "目標" },
      },
    ]

    it("3 件の値の一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withSamples([1.2, 1.4, 1.3]))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Samples", title: "架空の計測" },
      ])
    })

    it("値が 2 件の一覧は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withSamples([1.2, 1.4]))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の原因の連鎖", () => {
    const withCauseChain = (link: object) => [
      { ...omit(ROOT, ["figureNone"]), figure: "cc" },
      ...VALID.slice(1),
      {
        id: "cc",
        component: "CauseChain",
        title: "架空の一覧が空になる原因",
        symptom: { text: "架空の一覧が空になる", evidence: "架空の記録に 0 件" },
        links: [{ text: "架空の検査が全件を落とす", evidence: "架空.ts:12", ...link }],
        fix: { text: "架空の上限を直す", state: "proposed" },
      },
    ]

    it("確定の段の連鎖は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withCauseChain({ certainty: "confirmed" }))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "CauseChain", title: "架空の一覧が空になる原因" },
      ])
    })

    it("確定でないのに確かめ方の無い段は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withCauseChain({ certainty: "inferred" }))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の停止の状況", () => {
    const halt = {
      id: "hp",
      component: "HaltPoint",
      stoppedAt: "架空の移行の 3 番目のフェーズ",
      cause: "架空の重複したキー",
      evidence: "架空.log:12",
      kept: [],
      reverted: ["架空の移行済みの行"],
      needs: "架空の重複の扱いの決定",
    }
    const withHalt = (part: object) => [
      { ...omit(ROOT, ["figureNone"]), figure: "hp" },
      ...VALID.slice(1),
      part,
    ]

    it("残したものが空の並びの停止の状況は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withHalt(halt))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "HaltPoint", kept: [], stoppedAt: "架空の移行の 3 番目のフェーズ" },
      ])
    })

    it("戻したものの欠けた停止の状況は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withHalt(omit(halt, ["reverted"])))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の所見の一覧", () => {
    const finding = { question: "架空の問い?", claim: "架空の所見", certainty: "confirmed" }
    const withClaims = (items: readonly object[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "cl" },
      ...VALID.slice(1),
      { id: "cl", component: "Claims", items },
    ]

    it("全部の項目が問いを持つ一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(
        withClaims([{ ...finding, source: "`架空.ts:3`" }]),
      )

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Claims", items: [{ question: "架空の問い?" }] },
      ])
    })

    it.each([
      ["出どころの無い問いつきの確定の項目は入力の検査", [finding], "Input validation error"],
      [
        "問いの無い項目が混ざると構造の検査",
        [
          { ...finding, source: "`架空.ts:3`" },
          { claim: "架空の主張", certainty: "confirmed" },
        ],
        "問いの無い主張はセクションに置く",
      ],
    ])("%sで差し戻す", async (_, items, text) => {
      const { reply, drawn } = await session().call(withClaims(items))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain(text)
      expect(drawn).toBeUndefined()
    })
  })

  it("主役の欄にレビューの指摘を置いた一覧は通り、重さが 2 値の外なら入力の検査で差し戻す", async () => {
    const withReview = (severity: string) => [
      { ...omit(ROOT, ["figureNone"]), figure: "rv" },
      ...VALID.slice(1),
      {
        id: "rv",
        component: "ReviewFindings",
        title: "架空のレビュー",
        items: [{ severity, title: "架空の指摘", location: "`架空.ts:1`", state: "open" }],
      },
    ]

    const accepted = await session().call(withReview("major"))
    const rejected = await session().call(withReview("critical"))

    expect(accepted.reply.isError).toBe(false)
    expect(reportOutline(staticOf(accepted.drawn?.components ?? [])).figure).toMatchObject([
      { component: "ReviewFindings", title: "架空のレビュー" },
    ])
    expect(rejected.reply.isError).toBe(true)
    expect(rejected.reply.text).toContain("Input validation error")
    expect(rejected.drawn).toBeUndefined()
  })

  it("同じターンの 2 回目の構造の違反は差し戻さず、判定へ進む", async () => {
    const live = session()

    await live.call(NESTED)
    const second = await live.call(NESTED)

    expect(second.reply.isError).toBe(false)
    expect(live.drafts).toHaveLength(1)
  })

  it("判定の差し戻しのあと一覧を直して出し直すと、新しい一覧の節で判定し描く", async () => {
    const live = session()
    const violating = [
      { ...ROOT, conclusion: ["架空の一文目。", "架空の二文目。", "架空の三文目。"] },
      ...VALID.slice(1),
    ]
    const fixed = [
      ROOT,
      { id: "sec", component: "Section", heading: "架空の直した節", children: ["p"] },
      paragraph("p", "架空の直した本文。"),
    ]

    const rejected = await live.call(violating)
    const resent = await live.call(fixed)

    expect(rejected.reply.isError).toBe(true)
    expect(resent.reply.isError).toBe(false)
    expect(reportOutline(live.drafts.at(-1)?.components ?? []).sections).toMatchObject([
      {
        kind: "section",
        heading: "架空の直した節",
        leaves: [{ component: "Paragraph", text: "架空の直した本文。" }],
      },
    ])
    expect(reportOutline(staticOf(resent.drawn?.components ?? [])).sections).toMatchObject([
      { heading: "架空の直した節" },
    ])
  })
})

describe("a2ui の report の定義", () => {
  it("説明文は REPORT_TOOL_DESCRIPTION で、引数は components だけを持つ", async () => {
    const report = await listedReport()

    expect(report.description).toBe(REPORT_TOOL_DESCRIPTION)
    expect(Object.keys(report.inputSchema.properties)).toEqual(["components"])
  })

  it("components の要素はカタログの部品のどれか", async () => {
    const report = await listedReport()

    expect(componentNames(report).toSorted()).toEqual(
      Object.keys(REPORT_COMPONENT_SCHEMAS).toSorted(),
    )
  })

  it("Report の締めのセリフと待ちの一言は、渡した表情の名前だけを選べる", async () => {
    const report = await listedReport()
    const reportPart = report.inputSchema.properties.components.items.oneOf.find(
      (part) => part.properties.component.const === "Report",
    )

    const speechRef = JSON.stringify({ $ref: "#/definitions/Speech" })
    expect(JSON.stringify(reportPart?.properties.closing)).toContain(speechRef)
    expect(JSON.stringify(reportPart?.properties.waitingLine)).toContain(speechRef)
    expect(JSON.stringify(report.inputSchema.definitions.Speech)).toContain(
      JSON.stringify(TOOL_EXPRESSIONS.map((choice) => choice.name)),
    )
  })
})

/** `tools/list` の応答のうち、ここで読む形（名前・説明文・引数の schema）。 */
const TOOLS_REPLY = z.object({
  id: z.literal(1),
  result: z.object({
    tools: z.array(
      z.object({ name: z.string(), description: z.string(), inputSchema: z.unknown() }),
    ),
  }),
})

/** report の引数の schema のうち、ここで読む形（`components` の要素の部品ごとの props と、締めのセリフの定義）。 */
const REPORT_INPUT_SCHEMA = z.object({
  definitions: z.object({ Speech: z.unknown() }),
  properties: z.object({
    components: z.object({
      items: z.object({
        oneOf: z.array(
          z.object({
            properties: z.looseObject({
              component: z.object({ const: z.string() }),
              closing: z.unknown().optional(),
              waitingLine: z.unknown().optional(),
            }),
          }),
        ),
      }),
    }),
  }),
})

async function listedReport() {
  const server = workServer([], [], createCallReview(), [], WORK_MODE)
  const reply = await mcpRequest(server, "tools/list", {}, TOOLS_REPLY)
  const report = reply.result.tools.find((tool) => tool.name === "report")
  if (report === undefined) {
    throw new Error("report が載っていない")
  }
  return {
    description: report.description,
    inputSchema: REPORT_INPUT_SCHEMA.parse(report.inputSchema),
  }
}

function componentNames(report: Awaited<ReturnType<typeof listedReport>>): readonly string[] {
  return report.inputSchema.properties.components.items.oneOf.map(
    (part) => part.properties.component.const,
  )
}
