import { describe, expect, it } from "vitest"

import {
  a2uiStructureFaultMessage,
  a2uiStructureFaults,
  repairedStructure,
} from "../../../../../src/server/report/core/rules/structure.ts"

const report = (children: readonly string[], extra: object = {}) => ({
  id: "root",
  component: "Report",
  conclusion: ["架空の結論。"],
  children,
  ...extra,
})

const slide = (id: string, fields: object) => ({
  id,
  component: "Slide",
  heading: "架空の見出し",
  ...fields,
})

const paragraph = (id: string) => ({ id, component: "Paragraph", text: "架空の文。" })

const graph = (id: string) => ({ id, component: "Graph", source: "A -> B" })

const table = (id: string) => ({ id, component: "Table", columns: ["a"], rows: [["1"]] })

// 正しい一覧。2枚のスライドが図・本文・畳んだ表を持ち、検証の行が1枚目を裏づける。
const VALID = [
  report(["s1", "s2"], { checks: [{ status: "ok", label: "架空", supports: ["s1"] }] }),
  slide("s1", { visual: "c1", text: "p1" }),
  slide("s2", { text: "p2", details: ["t1"] }),
  graph("c1"),
  paragraph("p1"),
  paragraph("p2"),
  table("t1"),
]

const messageOf = (fault: Parameters<typeof a2uiStructureFaultMessage>[0]): string =>
  String(JSON.parse(a2uiStructureFaultMessage(fault)).error.message)

describe("スライドで組んだ本文の構造の規約", () => {
  it("正しい一覧は通り、checks の supports は Slide を指せる", () => {
    expect(a2uiStructureFaults(VALID, "slides")).toEqual([])
  })

  it.each([
    [
      "根の子に Slide でない部品",
      [report(["s1", "p9"]), slide("s1", { text: "p1" }), paragraph("p1"), paragraph("p9")],
      [{ kind: "report-child-not-slide", pointer: "/components/0/children/1" }],
    ],
    [
      "checks の supports に Slide でない部品",
      [
        report(["s1"], { checks: [{ status: "ok", label: "架空", supports: ["p1"] }] }),
        slide("s1", { text: "p1" }),
        paragraph("p1"),
      ],
      [{ kind: "supports-not-slide", pointer: "/components/0/checks/0/supports/0" }],
    ],
    [
      "visual も text も無い Slide",
      [report(["s1"]), slide("s1", { details: ["t1"] }), table("t1")],
      [{ kind: "slide-without-body", pointer: "/components/1" }],
    ],
    [
      "text に Paragraph でない部品",
      [report(["s1"]), slide("s1", { text: "t1" }), table("t1")],
      [{ kind: "slide-text-not-paragraph", pointer: "/components/1/text" }],
    ],
    [
      "visual に Paragraph",
      [report(["s1"]), slide("s1", { visual: "p1" }), paragraph("p1")],
      [{ kind: "slide-visual-prose", pointer: "/components/1/visual" }],
    ],
    [
      "visual に Markdown",
      [
        report(["s1"]),
        slide("s1", { visual: "m1" }),
        { id: "m1", component: "Markdown", markdown: "架空" },
      ],
      [{ kind: "slide-visual-prose", pointer: "/components/1/visual" }],
    ],
    [
      "visual に Slide",
      [report(["s1"]), slide("s1", { visual: "s2" }), slide("s2", { text: "p1" }), paragraph("p1")],
      [{ kind: "misplaced-component", pointer: "/components/1/visual" }],
    ],
    [
      "details に Slide",
      [
        report(["s1"]),
        slide("s1", { text: "p1", details: ["s2"] }),
        slide("s2", { text: "p2" }),
        paragraph("p1"),
        paragraph("p2"),
      ],
      [{ kind: "misplaced-component", pointer: "/components/1/details/0" }],
    ],
    [
      "配置の部品の子に Slide",
      [
        report(["s1"]),
        slide("s1", { visual: "g" }),
        { id: "g", component: "Grid", children: ["c1", "s2"] },
        graph("c1"),
        slide("s2", { text: "p1" }),
        paragraph("p1"),
      ],
      [{ kind: "misplaced-component", pointer: "/components/2/children/1" }],
    ],
    [
      "Section（知らない部品で、その子は辿らない）",
      [
        report(["s1", "sec"]),
        slide("s1", { text: "p1" }),
        paragraph("p1"),
        { id: "sec", component: "Section", heading: "架空", children: ["p2"] },
        paragraph("p2"),
      ],
      [
        { kind: "unknown-component", pointer: "/components/3/component" },
        { kind: "unreferenced-component", pointer: "/components/4" },
      ],
    ],
  ] as const)("%s は差し戻す", (_, components, faults) => {
    expect(a2uiStructureFaults(components, "slides")).toEqual(faults)
  })

  it("visual の先頭の memo の Note は memo-without-owner で、補正すれば通る", () => {
    const components = [
      report(["s1"]),
      slide("s1", { visual: "n", text: "p1" }),
      { id: "n", component: "Note", tone: "memo", text: "架空の注記。" },
      paragraph("p1"),
    ]
    const faults = a2uiStructureFaults(components, "slides")

    expect(faults).toEqual([{ kind: "memo-without-owner", pointer: "/components/1/visual" }])
    const repaired = repairedStructure(components, faults)
    expect(repaired.components[2]).toMatchObject({ id: "n", tone: "info" })
    expect(a2uiStructureFaults(repaired.components, "slides")).toEqual([])
  })

  it.each([
    [
      "supports-undefined",
      [
        report(["s1"], { checks: [{ status: "ok", label: "架空", supports: ["nothing"] }] }),
        slide("s1", { text: "p1" }),
        paragraph("p1"),
      ],
    ],
    [
      "unreferenced-image",
      [
        report(["s1"]),
        slide("s1", { text: "p1" }),
        paragraph("p1"),
        { id: "pic", component: "Picture", path: "架空/a.png" },
      ],
    ],
    [
      "shared-reference",
      [
        report(["s1", "s2"]),
        slide("s1", { text: "p1" }),
        slide("s2", { text: "p1" }),
        paragraph("p1"),
      ],
    ],
  ] as const)("%s の差し戻し文は Section と Report.figure を名指さない", (kind, components) => {
    const fault = a2uiStructureFaults(components, "slides").find((each) => each.kind === kind)

    expect(fault).toBeDefined()
    if (fault === undefined) return
    expect(messageOf(fault)).not.toMatch(/Section|Report\.figure/)
  })

  it("sections では Slide を知らない部品として落とし、その子を辿らない", () => {
    expect(a2uiStructureFaults(VALID, "sections")).toEqual([
      { kind: "unknown-component", pointer: "/components/1/component" },
      { kind: "unknown-component", pointer: "/components/2/component" },
      { kind: "unreferenced-component", pointer: "/components/3" },
      { kind: "unreferenced-component", pointer: "/components/4" },
      { kind: "unreferenced-component", pointer: "/components/5" },
      { kind: "unreferenced-component", pointer: "/components/6" },
    ])
  })
})
