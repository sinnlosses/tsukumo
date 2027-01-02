// `report` を A2UI の部品の一覧で受ける版（`a2ui`）を、モデルが見るのと同じ `tools/list` / `tools/call` で確かめる。

import { describe, expect, it } from "vitest"
import { z } from "zod"

import { REPORT_TOOL_DESCRIPTION } from "../../../../../src/server/report/core/prompt/report-tool.ts"
import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { REPORT_COMPONENT_SCHEMAS } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import { mcpRequest } from "../../../../fixture/mcp-server.ts"
import { TOOL_EXPRESSIONS, WORK_MODE, workServer } from "../../../../fixture/sdk-tool.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"
import { optionCompare, paragraph, ROOT, session, VALID } from "./sdk-report-tool-a2ui-harness.ts"

const picture = (id: string) => ({
  id,
  component: "Picture",
  path: "shots/架空の画面.png",
  caption: "架空の画面が見える。",
})

/** 3 つ目の部品（`Section`）の子に `Section` を置いた一覧。 */
const NESTED = [
  ROOT,
  paragraph("p", "架空の本文。"),
  { id: "sec", component: "Section", heading: "架空のセクション", children: ["inner"] },
  { id: "inner", component: "Section", heading: "架空の内側", children: ["p"] },
]

describe("a2ui の report の受理と差し戻し", () => {
  it("正しい一覧は ok で通し、ターンを閉じ、写した節を描く", async () => {
    const live = session()

    const { reply, drawn } = await live.call(VALID)

    expect(reply).toEqual({ text: "ok", isError: false, endsTurn: true })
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
      reasons: ["a2ui-structure"],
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

  it("sessionRemaining・waitingLine・turnTitle を欠いても差し戻さず通し、補った欄を理由名で記録に残す", async () => {
    const live = session()
    const {
      sessionRemaining: _remaining,
      waitingLine: _waiting,
      turnTitle: _turnTitle,
      ...bare
    } = ROOT

    const { reply, drawn, rejected, counted } = await live.call([bare, ...VALID.slice(1)])

    expect(reply.isError).toBe(false)
    expect(rejected).toBeUndefined()
    expect(drawn?.sessionRemaining).toEqual({ kind: "unrecorded" })
    expect(drawn?.waitingLine).toEqual({ kind: "none" })
    expect(drawn?.turnTitle).toBeUndefined()
    expect(counted).toMatchObject({
      reasons: ["missing-session-remaining", "missing-waiting-line", "missing-turn-title"],
    })
  })

  it("turnTitle を付けた report は受理し、20字を超えた分を切ってイベントに載せる", async () => {
    const live = session()

    const { reply, drawn, counted } = await live.call([
      { ...ROOT, turnTitle: "あいうえおかきくけこさしすせそたちつてとなに" },
      ...VALID.slice(1),
    ])

    expect(reply.isError).toBe(false)
    expect(drawn?.turnTitle).toBe("あいうえおかきくけこさしすせそたちつてと")
    expect(counted).toBeUndefined()
  })

  it("closing を欠いた report は今までどおり差し戻す", async () => {
    const live = session()
    const { closing: _closing, ...bare } = ROOT

    const { reply, rejected } = await live.call([bare, ...VALID.slice(1)])

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain("closing")
    expect(rejected).toMatchObject({ reasons: ["tool-error"] })
  })

  it("辿れない部品に画像があれば捨てずに差し戻し、その部品を path で指して Report.figure か節に書くよう言う", async () => {
    const live = session()

    const { reply, rejected } = await live.call([...VALID, picture("shot")])

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('"path":"/components/3"')
    expect(reply.text).toContain("Report.figure")
    expect(live.drafts).toEqual([])
    expect(rejected).toMatchObject({
      reasons: ["a2ui-structure"],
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

  it("同じターンの 2 回目の構造の違反は差し戻さず、判定へ進む", async () => {
    const live = session()

    await live.call(NESTED)
    const second = await live.call(NESTED)

    expect(second.reply.isError).toBe(false)
    expect(live.drafts).toHaveLength(1)
  })

  it("判定の差し戻しのあと一覧を直して出し直すと、新しい一覧の節で判定し描く", async () => {
    const live = session()
    const violating = [{ ...ROOT, conclusion: ["架空の见出し。"] }, ...VALID.slice(1)]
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

describe("a2ui の report の補正して通す構造の違反", () => {
  const option = (name: string, recommended?: boolean) => ({
    name,
    draft: "架空の下書き",
    recommended,
  })

  it("節の先頭の memo の Note は差し戻さず、通常の Note（info）にして描き、理由名を記録に残す", async () => {
    const live = session()

    const { reply, drawn, rejected, counted } = await live.call([
      ROOT,
      { id: "sec", component: "Section", heading: "架空のセクション", children: ["n", "p"] },
      { id: "n", component: "Note", tone: "memo", text: "架空の注記。" },
      paragraph("p", "架空の本文。"),
    ])

    expect(reply.isError).toBe(false)
    expect(rejected).toBeUndefined()
    expect(drawn?.components.find((part) => part.id === "n")).toMatchObject({ tone: "info" })
    expect(counted).toMatchObject({ reasons: expect.arrayContaining(["memo-without-owner"]) })
  })

  it("favor の無い favorOptions は差し戻さず、選択肢を除いて描き、理由名を記録に残す", async () => {
    const live = session()

    const { reply, drawn, rejected, counted } = await live.call([
      { ...ROOT, favorOptions: [option("甲"), option("乙")] },
      ...VALID.slice(1),
    ])

    expect(reply.isError).toBe(false)
    expect(rejected).toBeUndefined()
    const root = drawn?.components.find((part) => part.id === "root")
    expect(root).toBeDefined()
    expect(root).not.toMatchObject({ favorOptions: expect.anything() })
    expect(counted).toMatchObject({ reasons: ["favor-options-without-favor"] })
  })

  it("favorOptions の勧める印が2つなら、favor が無くても従来どおり差し戻す", async () => {
    const live = session()

    const { reply, rejected } = await live.call([
      { ...ROOT, favorOptions: [option("甲", true), option("乙", true)] },
      ...VALID.slice(1),
    ])

    expect(reply.isError).toBe(true)
    expect(rejected).toBeDefined()
  })
})

function componentNames(report: Awaited<ReturnType<typeof listedReport>>): readonly string[] {
  return report.inputSchema.properties.components.items.oneOf.map(
    (part) => part.properties.component.const,
  )
}
