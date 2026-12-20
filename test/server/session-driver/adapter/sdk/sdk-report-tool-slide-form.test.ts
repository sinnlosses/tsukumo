// 本文の組み方 `slides` で起こした `report` を、モデルが見るのと同じ `tools/list` / `tools/call` で確かめる（ADR 0159 論点2・5）。

import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  REPORT_SLIDE_DESCRIPTION,
  SLIDES_A2UI_COMPONENTS_DESCRIPTION,
  SLIDES_REPORT_TOOL_DESCRIPTION,
  slideVisualDescription,
} from "../../../../../src/server/report/core/prompt/slide-prompt.ts"
import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import {
  type CallReview,
  createCallReview,
} from "../../../../../src/server/session-driver/core/call-review.ts"
import type { SessionMode } from "../../../../../src/server/session-driver/core/session-driver.ts"
import { callTool, mcpRequest } from "../../../../fixture/mcp-server.ts"
import { WORK_MODE, workServer } from "../../../../fixture/sdk-tool.ts"
import { paragraph, ROOT } from "./sdk-report-tool-a2ui-harness.ts"

const SLIDES_MODE = { ...WORK_MODE, reportBodyForm: "slides" } as const satisfies SessionMode

const { figureNone: _figureNone, ...SLIDES_ROOT } = { ...ROOT, children: ["s1"] }

const SLIDE = { id: "s1", component: "Slide", heading: "架空のスライドの結論。", text: "p" }

const TOOLS_REPLY = z.object({
  result: z.object({
    tools: z.array(
      z.object({ name: z.string(), description: z.string(), inputSchema: z.unknown() }),
    ),
  }),
})

const PART_SCHEMA = z.object({
  description: z.string().optional(),
  properties: z.looseObject({ component: z.object({ const: z.string() }) }),
})

const REPORT_INPUT_SCHEMA = z.object({
  properties: z.object({
    components: z.object({
      description: z.string(),
      items: z.object({ oneOf: z.array(PART_SCHEMA) }),
    }),
  }),
})

async function listedReport(mode: SessionMode) {
  const reply = await mcpRequest(
    workServer([], [], undefined, [], mode),
    "tools/list",
    {},
    TOOLS_REPLY,
  )
  const report = reply.result.tools.find((tool) => tool.name === "report")
  if (report === undefined) {
    throw new Error("report が載っていない")
  }
  const { components } = REPORT_INPUT_SCHEMA.parse(report.inputSchema).properties
  const partOf = (name: string) =>
    components.items.oneOf.find((part) => part.properties.component.const === name)
  return { description: report.description, components, partOf }
}

describe("slides で起こした report の定義", () => {
  it("合併に Slide があって Section が無く、Report に figure・figureNone が無い", async () => {
    const { partOf } = await listedReport(SLIDES_MODE)

    expect(partOf("Slide")).toBeDefined()
    expect(partOf("Section")).toBeUndefined()
    expect(Object.keys(partOf("Report")?.properties ?? {})).not.toContain("figure")
    expect(Object.keys(partOf("Report")?.properties ?? {})).not.toContain("figureNone")
  })

  it("道具・components・Slide・visual の説明が slides の文になる", async () => {
    const { description, components, partOf } = await listedReport(SLIDES_MODE)
    const visual = z.object({ description: z.string() }).parse(partOf("Slide")?.properties.visual)

    expect(description).toBe(SLIDES_REPORT_TOOL_DESCRIPTION)
    expect(components.description).toBe(SLIDES_A2UI_COMPONENTS_DESCRIPTION)
    expect(partOf("Slide")?.description).toBe(REPORT_SLIDE_DESCRIPTION)
    expect(visual.description).toBe(slideVisualDescription(SLIDES_MODE.figurePreference))
  })

  it("sections で起こした合併には Slide が無く、Section と Report の figure がある", async () => {
    const { partOf } = await listedReport(WORK_MODE)

    expect(partOf("Slide")).toBeUndefined()
    expect(partOf("Section")).toBeDefined()
    expect(Object.keys(partOf("Report")?.properties ?? {})).toContain("figure")
  })
})

describe("slides で起こした report の入力の検査", () => {
  it("slides の正しい一覧は通り、判定に渡る下書きが slides の組み方を持つ", async () => {
    const inner = createCallReview()
    const drafts: ReportDraft[] = []
    const review: CallReview = {
      ...inner,
      judgeReport: (draft) => {
        drafts.push(draft)
        return inner.judgeReport(draft)
      },
    }

    const reply = await callTool(workServer([], [], review, [], SLIDES_MODE), "report", {
      components: [SLIDES_ROOT, SLIDE, paragraph("p", "架空の本文。")],
    })

    expect(reply.isError).toBe(false)
    expect(drafts.map((draft) => draft.reportBodyForm)).toEqual(["slides"])
  })

  it("slides で Section を書いた呼び出しは入力の検査で落ちる", async () => {
    const reply = await callTool(workServer([], [], undefined, [], SLIDES_MODE), "report", {
      components: [
        { ...SLIDES_ROOT, children: ["sec"] },
        { id: "sec", component: "Section", heading: "架空のセクション", children: ["p"] },
        paragraph("p", "架空の本文。"),
      ],
    })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain("Input validation error")
  })

  it("sections で Slide を書いた呼び出しは入力の検査で落ちる", async () => {
    const reply = await callTool(workServer(), "report", {
      components: [{ ...ROOT, children: ["s1"] }, SLIDE, paragraph("p", "架空の本文。")],
    })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain("Input validation error")
  })
})
