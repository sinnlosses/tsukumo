import { describe, expect, it } from "vitest"

import {
  createReportInheritance,
  reportRootOf,
} from "../../../../../src/server/report/core/review/report-inheritance.ts"
import type { ReportArgumentField } from "../../../../../src/shared/report/report-argument-size.ts"
import type {
  ReportCalledEvent,
  SessionEvent,
} from "../../../../../src/shared/session/session-event.ts"
import { reportEvent } from "../../../../fixture/report-event.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const finished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の差し戻し" : "ok",
  isError,
})

/** 渡した欄だけを `argumentChars.fields` に載せた `report`。 */
const called = (
  toolUseId: string,
  passed: readonly ReportArgumentField[],
  values: Partial<Omit<ReportCalledEvent, "kind">> = {},
): ReportCalledEvent =>
  reportEvent({
    toolUseId,
    argumentChars: { total: 10, fields: Object.fromEntries(passed.map((field) => [field, 1])) },
    ...values,
  })

const CLOSING = { kind: "speech", text: "架空の締め", expression: "default" } as const
const WAITING = { kind: "speech", text: "架空の待ちの一言", expression: "default" } as const
const CHECK = {
  status: "ok",
  label: "架空の検査",
  figure: "",
  command: "",
  detail: "",
  howToVerify: "",
} as const

const REJECTED = called(
  "toolu_r1",
  ["conclusion", "favor", "checks", "title", "sessionSummary", "closing", "waitingLine"],
  {
    conclusion: "架空の差し戻された結論",
    favor: "架空のお願い",
    checks: [CHECK],
    sessionSummary: "架空の要約",
    closing: CLOSING,
    waitingLine: WAITING,
  },
)

/** 差し戻しの1回を流し終えたフェーズを返す。 */
function afterRejection(): ReturnType<typeof createReportInheritance> {
  const inheritance = createReportInheritance()
  inheritance.pass(REJECTED)
  inheritance.pass(finished("toolu_r1", true))
  return inheritance
}

describe("ReportInheritance", () => {
  it("差し戻しのあとの呼び出しは、渡さなかった欄を差し戻した値で埋め、その名前を inheritedFields に入れる", () => {
    const inheritance = afterRejection()

    expect(
      inheritance.pass(called("toolu_r2", ["conclusion"], { conclusion: "架空の直した結論" })),
    ).toEqual(
      called("toolu_r2", ["conclusion"], {
        conclusion: "架空の直した結論",
        favor: "架空のお願い",
        checks: [CHECK],
        sessionSummary: "架空の要約",
        closing: CLOSING,
        waitingLine: WAITING,
        inheritedFields: ["favor", "checks", "title", "sessionSummary", "closing", "waitingLine"],
      }),
    )
  })

  it("空の値を渡した欄は引き継がずに上書きする", () => {
    const inheritance = afterRejection()
    const resent = called("toolu_r2", ["favor", "checks"], {
      conclusion: "",
      favor: "",
      checks: [],
    })

    expect(inheritance.pass(resent)).toMatchObject({
      conclusion: "架空の差し戻された結論",
      favor: "",
      checks: [],
      inheritedFields: ["conclusion", "title", "sessionSummary", "closing", "waitingLine"],
    })
  })

  it("差し戻しが続けば、土台はいちばん新しい差し戻しの埋めたあとの姿になる", () => {
    const inheritance = afterRejection()
    inheritance.pass(
      called("toolu_r2", ["favor"], { conclusion: "", favor: "架空の二度目のお願い" }),
    )
    inheritance.pass(finished("toolu_r2", true))

    expect(inheritance.pass(called("toolu_r3", ["checks"], { conclusion: "" }))).toMatchObject({
      conclusion: "架空の差し戻された結論",
      favor: "架空の二度目のお願い",
      checks: [],
      inheritedFields: ["conclusion", "favor", "title", "sessionSummary", "closing", "waitingLine"],
    })
  })

  describe("最上位の欄", () => {
    type Values = Partial<Omit<ReportCalledEvent, "kind">>
    const speech = (text: string) => ({ kind: "speech", text, expression: "default" }) as const
    const figures = (value: string) =>
      ["1", "2", "3"].map((suffix) => ({
        before: "",
        value: `${value}${suffix}`,
        total: "",
        label: "架空の数",
        series: [],
        better: "" as const,
        target: "",
        targetGap: "",
        change: "",
      }))
    const taskOf = (name: string) =>
      ({ kind: "task", id: "T-1", name, outcome: "stopped", genre: "unspecified" }) as const

    it.each([
      {
        field: "task",
        base: { task: taskOf("架空の土台の作業") },
        empty: { task: { kind: "none" } },
        resent: { task: taskOf("架空の直した作業") },
      },
      {
        field: "workPlanClosing",
        base: { workPlanClosing: "stopped" },
        empty: { workPlanClosing: "none" },
        resent: { workPlanClosing: "finished" },
      },
      {
        field: "conclusion",
        base: {
          conclusion: "架空の土台の結論",
          conclusionSentenceChars: [3, 4],
          conclusionFirstSentence: "架空の土台の一文",
        },
        empty: { conclusion: "", conclusionSentenceChars: [], conclusionFirstSentence: "" },
        resent: {
          conclusion: "架空の直した結論",
          conclusionSentenceChars: [8],
          conclusionFirstSentence: "架空の直した一文",
        },
      },
      {
        field: "keyFigures",
        base: { keyFigures: figures("10") },
        empty: { keyFigures: [] },
        resent: { keyFigures: figures("20") },
      },
      {
        field: "favor",
        base: { favor: "架空の土台のお願い" },
        empty: { favor: "" },
        resent: { favor: "架空の直したお願い" },
      },
      {
        field: "checks",
        base: { checks: [CHECK] },
        empty: { checks: [] },
        resent: { checks: [{ ...CHECK, label: "架空の直した検査" }] },
      },
      {
        field: "title",
        base: { title: "架空の土台の題" },
        empty: { title: "" },
        resent: { title: "架空の直した題" },
      },
      {
        field: "sessionSummary",
        base: { sessionSummary: "架空の土台の要約" },
        empty: { sessionSummary: undefined },
        resent: { sessionSummary: "架空の直した要約" },
      },
      {
        field: "sessionRemaining",
        base: { sessionRemaining: { kind: "remaining", text: "架空の土台の残り" } },
        empty: { sessionRemaining: { kind: "none" } },
        resent: { sessionRemaining: { kind: "remaining", text: "架空の直した残り" } },
      },
      {
        field: "closing",
        base: { closing: speech("架空の土台の締め") },
        empty: { closing: { kind: "none" } },
        resent: { closing: speech("架空の直した締め") },
      },
      {
        field: "waitingLine",
        base: { waitingLine: speech("架空の土台の一言") },
        empty: { waitingLine: { kind: "none" } },
        resent: { waitingLine: speech("架空の直した一言") },
      },
    ] satisfies readonly {
      readonly field: ReportArgumentField
      readonly base: Values
      readonly empty: Values
      readonly resent: Values
    }[])(
      "$field は、省けば土台の値、空の値を渡せば空、値を渡せば渡した値になる",
      ({ field, base, empty, resent }) => {
        const inheritance = createReportInheritance()
        inheritance.pass(called("toolu_r1", [field], base))
        inheritance.pass(finished("toolu_r1", true))

        expect(inheritance.fill(called("toolu_r2", []))).toMatchObject(base)
        expect(inheritance.fill(called("toolu_r2", [field], empty))).toMatchObject(empty)
        expect(inheritance.fill(called("toolu_r2", [field], resent))).toMatchObject(resent)
      },
    )
  })

  describe("本文の欄（sections・body・figure）", () => {
    const COMPONENTS = [
      { id: "p", component: "Paragraph", text: "架空の文。", fold: "", aside: "" },
    ] as const satisfies ReportCalledEvent["components"]
    const rejectedWith = (
      field: "sections" | "body" | "figure",
      values: Partial<Omit<ReportCalledEvent, "kind">>,
    ): ReturnType<typeof createReportInheritance> => {
      const inheritance = createReportInheritance()
      inheritance.pass(called("toolu_r1", [field], values))
      inheritance.pass(finished("toolu_r1", true))
      return inheritance
    }

    it("sections を渡した土台は、本文を渡さない呼び出しに部品の一覧と落とした数ごと引き継ぐ", () => {
      const inheritance = rejectedWith("sections", { components: COMPONENTS, droppedCount: 2 })

      expect(inheritance.pass(called("toolu_r2", []))).toMatchObject({
        components: COMPONENTS,
        droppedCount: 2,
        inheritedFields: ["sections"],
      })
    })

    it("body を渡した土台は、本文を渡さない呼び出しに壊れたフェンスの数ごと引き継ぐ", () => {
      const inheritance = rejectedWith("body", { components: COMPONENTS, brokenFenceCount: 1 })

      expect(inheritance.pass(called("toolu_r2", []))).toMatchObject({
        components: COMPONENTS,
        brokenFenceCount: 1,
        inheritedFields: ["body"],
      })
    })

    it("土台が sections でも、body を渡したら sections を引き継がない", () => {
      const inheritance = rejectedWith("sections", { components: COMPONENTS, droppedCount: 2 })

      expect(inheritance.pass(called("toolu_r2", ["body"], { brokenFenceCount: 1 }))).toMatchObject(
        { components: [], droppedCount: 0, brokenFenceCount: 1, inheritedFields: [] },
      )
    })

    it("土台が body でも、sections を渡したら body を引き継がない", () => {
      const inheritance = rejectedWith("body", { components: COMPONENTS, brokenFenceCount: 1 })

      expect(inheritance.pass(called("toolu_r2", ["sections"]))).toMatchObject({
        components: [],
        brokenFenceCount: 0,
        inheritedFields: [],
      })
    })

    it("図は本文と一緒に部品の一覧に載るので、本文を渡した呼び出しに引き継がず、渡さなければ引き継ぐ", () => {
      const inheritance = rejectedWith("figure", { components: COMPONENTS })

      expect(inheritance.pass(called("toolu_r2", ["sections"]))).toMatchObject({
        components: [],
        inheritedFields: [],
      })
      expect(inheritance.fill(called("toolu_r3", []))).toMatchObject({
        components: COMPONENTS,
        inheritedFields: ["figure"],
      })
    })
  })

  describe("根の figure と workDone", () => {
    const FIG = {
      id: "fig",
      component: "Paragraph",
      text: "架空の図。",
      fold: "",
      aside: "",
    } as const
    const rootWith = (props: { readonly figure?: string; readonly workDone?: string }) =>
      ({
        id: "root",
        component: "Report",
        children: ["s1"],
        ...props,
      }) satisfies ReportCalledEvent["components"][number]
    const SECTION = {
      id: "s1",
      component: "Section",
      heading: "架空の節",
      children: ["p"],
    } satisfies ReportCalledEvent["components"][number]
    const PARAGRAPH = {
      id: "p",
      component: "Paragraph",
      text: "架空の文。",
      fold: "",
      aside: "",
    } as const
    const rejected = () => {
      const inheritance = createReportInheritance()
      inheritance.pass(
        called("toolu_r1", ["workDone", "figure", "sections"], {
          components: [
            rootWith({ figure: "fig", workDone: "架空のしたこと" }),
            SECTION,
            PARAGRAPH,
            FIG,
          ],
        }),
      )
      inheritance.pass(finished("toolu_r1", true))
      return inheritance
    }

    it("figure を省いて同じ ID の部品を渡した出し直しは、根の figure を埋めて inheritedFields に入れる", () => {
      const resent = called("toolu_r2", ["sections", "workDone"], {
        components: [rootWith({ workDone: "架空の直したこと" }), SECTION, PARAGRAPH, FIG],
      })

      expect(rejected().pass(resent)).toMatchObject({
        components: [
          rootWith({ figure: "fig", workDone: "架空の直したこと" }),
          SECTION,
          PARAGRAPH,
          FIG,
        ],
        inheritedFields: ["figure"],
      })
    })

    it("前の figure が指す ID の部品が今回の一覧に無ければ、引き継がない", () => {
      const resent = called("toolu_r2", ["sections", "workDone"], {
        components: [rootWith({ workDone: "架空の直したこと" }), SECTION, PARAGRAPH],
      })

      expect(rejected().pass(resent)).toMatchObject({
        components: [rootWith({ workDone: "架空の直したこと" }), SECTION, PARAGRAPH],
        inheritedFields: [],
      })
    })

    it("workDone を省いた出し直しは、根の workDone を前の値で埋める", () => {
      const resent = called("toolu_r2", ["sections", "figure"], {
        components: [rootWith({ figure: "fig" }), SECTION, PARAGRAPH, FIG],
      })

      expect(rejected().pass(resent)).toMatchObject({
        components: [
          rootWith({ figure: "fig", workDone: "架空のしたこと" }),
          SECTION,
          PARAGRAPH,
          FIG,
        ],
        inheritedFields: ["workDone"],
      })
    })
  })

  describe("根の keyFigureConditions", () => {
    const CONDITIONS = { runs: 10, subject: "架空の起動", method: "架空の手段" }
    const rootWith = (props: { readonly keyFigureConditions?: typeof CONDITIONS }) =>
      ({
        id: "root",
        component: "Report",
        children: ["s1"],
        ...props,
      }) satisfies ReportCalledEvent["components"][number]
    const SECTION = {
      id: "s1",
      component: "Section",
      heading: "架空の節",
      children: [],
    } satisfies ReportCalledEvent["components"][number]
    const rejected = () => {
      const inheritance = createReportInheritance()
      inheritance.pass(
        called("toolu_r1", ["keyFigureConditions", "sections"], {
          components: [rootWith({ keyFigureConditions: CONDITIONS }), SECTION],
        }),
      )
      inheritance.pass(finished("toolu_r1", true))
      return inheritance
    }

    it("省いた出し直しは、根の keyFigureConditions を前の値で埋めて inheritedFields に入れる", () => {
      const resent = called("toolu_r2", ["sections"], { components: [rootWith({}), SECTION] })

      expect(rejected().pass(resent)).toMatchObject({
        components: [rootWith({ keyFigureConditions: CONDITIONS }), SECTION],
        inheritedFields: ["keyFigureConditions"],
      })
    })

    it("渡した出し直しは、渡した値で上書きする", () => {
      const fixed = { ...CONDITIONS, runs: 20 }
      const resent = called("toolu_r2", ["sections", "keyFigureConditions"], {
        components: [rootWith({ keyFigureConditions: fixed }), SECTION],
      })

      expect(rejected().pass(resent)).toMatchObject({
        components: [rootWith({ keyFigureConditions: fixed }), SECTION],
        inheritedFields: [],
      })
    })
  })

  describe("本文を渡して根の欄を省いた出し直し", () => {
    type Part = ReportCalledEvent["components"][number]
    type RootProps = Partial<
      Omit<Extract<Part, { readonly component: "Report" }>, "id" | "component" | "children">
    >
    const PARTS = [
      { id: "s1", component: "Section", heading: "架空の節", children: ["p"] },
      { id: "p", component: "Paragraph", text: "架空の文。", fold: "", aside: "" },
      { id: "r1", component: "Paragraph", text: "架空の根拠。", fold: "", aside: "" },
      { id: "fig", component: "Paragraph", text: "架空の図。", fold: "", aside: "" },
    ] as const satisfies readonly Part[]
    const R2 = {
      id: "r2",
      component: "Paragraph",
      text: "架空の別の根拠。",
      fold: "",
      aside: "",
    } as const satisfies Part
    const withRoot = (props: RootProps, parts: readonly Part[] = PARTS): readonly Part[] => [
      { id: "root", component: "Report", children: ["s1"], ...props },
      ...parts,
    ]

    /** `rejected` を差し戻したあとの `resent` を、土台で埋めて返す。 */
    const resend = (rejected: ReportCalledEvent, resent: ReportCalledEvent): ReportCalledEvent => {
      const inheritance = createReportInheritance()
      inheritance.pass(rejected)
      inheritance.pass(finished(rejected.toolUseId, true))
      return inheritance.fill(resent)
    }

    it.each([
      {
        field: "nextSteps",
        props: { nextSteps: [{ name: "架空の種類", draft: "架空の依頼をして" }] },
      },
      {
        field: "retrospective",
        props: {
          retrospective: {
            summary: "架空の振り返り。",
            drafts: ["架空のドラフト"],
            blocks: ["r1"],
          },
        },
      },
      { field: "notDone", props: { notDone: ["架空のやっていないこと"] } },
      {
        field: "favorOptions",
        props: { favorOptions: [{ name: "架空の案", draft: "架空の案で進めて" }] },
      },
      {
        field: "sources",
        props: { sources: [{ id: "src", title: "架空の出典", url: "https://example.com/" }] },
      },
      { field: "terms", props: { terms: [{ term: "架空の語", note: "架空の注" }] } },
      { field: "defs", props: { defs: { total: "1 + 2" } } },
      { field: "conclusion", props: { conclusion: ["架空の差し戻された結論"] } },
      { field: "checks", props: { checks: [{ ...CHECK, supports: ["s1"] }] } },
    ] satisfies readonly { readonly field: string; readonly props: RootProps }[])(
      "$field を省いた出し直しは、根の $field を差し戻した値で埋める",
      ({ props }) => {
        const filled = resend(
          called("toolu_r1", ["sections"], { components: withRoot(props) }),
          called("toolu_r2", ["sections"], { components: withRoot({}) }),
        )

        expect(reportRootOf(filled)).toMatchObject(props)
      },
    )

    it("空の値を渡した欄は、引き継がずに上書きする", () => {
      const filled = resend(
        called("toolu_r1", ["sections"], {
          components: withRoot({ notDone: ["架空のやっていないこと"] }),
        }),
        called("toolu_r2", ["sections"], { components: withRoot({ notDone: [] }) }),
      )

      expect(reportRootOf(filled)?.notDone).toEqual([])
    })

    it("retrospective の blocks は、今回の部品の一覧に在る ID だけを引き継ぐ", () => {
      const filled = resend(
        called("toolu_r1", ["sections", "retrospective"], {
          components: withRoot(
            { retrospective: { summary: "架空の振り返り。", drafts: [], blocks: ["r1", "r2"] } },
            [...PARTS, R2],
          ),
        }),
        called("toolu_r2", ["sections"], { components: withRoot({}) }),
      )

      expect(reportRootOf(filled)?.retrospective).toEqual({
        summary: "架空の振り返り。",
        drafts: [],
        blocks: ["r1"],
      })
    })

    describe("図の枠（figure・figureNone）", () => {
      const rejectedWithoutFigure = called("toolu_r1", ["sections", "figure"], {
        components: withRoot({ figureNone: "no-shape" }),
      })

      it("figure も figureNone も持たない出し直しは、figureNone を引き継いで inheritedFields に figure を入れる", () => {
        const filled = resend(
          rejectedWithoutFigure,
          called("toolu_r2", ["sections"], { components: withRoot({}) }),
        )

        expect(reportRootOf(filled)).toMatchObject({ figureNone: "no-shape" })
        expect(filled.inheritedFields).toContain("figure")
      })

      it.each([
        { field: "figure", props: { figure: "fig" } },
        { field: "figureNone", props: { figureNone: "short-answer" } },
      ] satisfies readonly { readonly field: string; readonly props: RootProps }[])(
        "$field を持つ出し直しは、figureNone を引き継がない",
        ({ props }) => {
          const filled = resend(
            rejectedWithoutFigure,
            called("toolu_r2", ["sections", "figure"], { components: withRoot(props) }),
          )

          expect(reportRootOf(filled)).toEqual({
            id: "root",
            component: "Report",
            children: ["s1"],
            ...props,
          })
          expect(filled.inheritedFields).not.toContain("figure")
        },
      )
    })
  })

  it("土台が無ければ report をそのまま返す", () => {
    const inheritance = createReportInheritance()
    const report = called("toolu_r1", ["favor"], { conclusion: "", favor: "架空のお願い" })

    expect(inheritance.pass(report)).toEqual(report)
  })

  it("fill は pass と同じ値で埋め、預からず土台も変えない", () => {
    const inheritance = afterRejection()
    const resent = called("toolu_r2", ["conclusion"], { conclusion: "架空の直した結論" })

    const filled = inheritance.fill(resent)
    inheritance.pass(finished("toolu_r2", false))

    expect(inheritance.pass(resent)).toEqual(filled)
    expect(filled.favor).toBe("架空のお願い")
  })

  const boundaries: Readonly<Record<string, SessionEvent>> = {
    "受け付けた（isError でない）結果": finished("toolu_r2", false),
    "ターンの頭（session-info）": {
      kind: "session-info",
      sessionId: checkedSessionId("fictional-session"),
      model: undefined,
      permissionMode: undefined,
      slashCommands: [],
      terminalSlashCommands: [],
      skillNames: [],
      agentNames: [],
    },
    "ターンの頭（turn-started）": { kind: "turn-started" },
    "ターンの頭（turn-resumed）": { kind: "turn-resumed" },
    "ターンの終わり（turn-finished）": { kind: "turn-finished", outcome: { kind: "completed" } },
    "利用者の依頼（request）": requestEvent(),
    "補足メッセージ（aside）": { kind: "aside", text: "架空の問い", images: [], documents: [] },
  }

  it.each(Object.entries(boundaries))("%s で土台を捨てる", (_name, boundary) => {
    const inheritance = afterRejection()
    inheritance.pass(called("toolu_r2", ["conclusion"], { conclusion: "架空の直した結論" }))
    inheritance.pass(boundary)
    const next = called("toolu_r3", ["conclusion"], { conclusion: "架空の次の結論" })

    expect(inheritance.pass(next)).toEqual(next)
  })
})
