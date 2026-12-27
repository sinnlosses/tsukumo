import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import {
  FenceFigure,
  isFenceFigureLanguage,
  type FenceFigureLanguage,
} from "../../../../../src/browser/features/report/renderer/fence-figure.tsx"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"

vi.mock("../../../../../src/browser/features/report/renderer/vendor-script.ts", () => ({
  loadVendorScript: () => new Promise(() => {}),
  preloadVendorScript: () => {},
}))

beforeAll(() => {
  stubIntersectionObserver(false)
})

afterEach(() => {
  cleanup()
})

const GAUGE = '{"kind":"numberLine","title":"架空","unit":"分","values":[1,2]}'
const SCATTER =
  '{"kind":"scatter","title":"架空","xName":"x","yName":"y","points":[{"x":1,"y":2,"label":"a","outlier":false}]}'
const HISTOGRAM =
  '{"kind":"histogram","title":"架空","unit":"分","bins":[{"from":0,"to":1,"count":2}]}'

const SPECS = {
  mermaid: "sequenceDiagram\n  A->>B: 架空\n",
  chart: '{"type":"bar","data":{"labels":[],"datasets":[]},"options":{}}',
  "number-line": GAUGE,
  bullet: GAUGE,
  scatter: SCATTER,
  histogram: HISTOGRAM,
} as const satisfies Record<FenceFigureLanguage, string>

const MARKERS = {
  mermaid: ".mermaid-figure",
  chart: ".chart-block",
  "number-line": "pre, svg",
  bullet: "pre, svg",
  scatter: "pre, svg[data-plot='scatter']",
  histogram: "pre, svg[data-plot='histogram']",
} as const satisfies Record<FenceFigureLanguage, string>

const LANGUAGES = [
  "mermaid",
  "chart",
  "number-line",
  "bullet",
  "scatter",
  "histogram",
] as const satisfies readonly FenceFigureLanguage[]

describe("FenceFigure", () => {
  it.each(LANGUAGES)("%s は対応する部品を描く", (language) => {
    const { container } = render(<FenceFigure language={language} spec={SPECS[language]} />)

    expect(container.querySelector(MARKERS[language])).not.toBeNull()
  })

  const bulletSpec = (better: object) =>
    JSON.stringify({
      kind: "bullet",
      title: "架空",
      unit: "件",
      ...better,
      rows: [80, 120].map((value) => ({
        label: `架空の${String(value)}`,
        value,
        target: 100,
        bands: [{ upTo: 100 }],
      })),
    })

  it("向きのある bullet は行ごとに値と達否の印を1回ずつ出す", () => {
    const { container, getByText } = render(
      <FenceFigure language="bullet" spec={bulletSpec({ better: "up", targetName: "目標" })} />,
    )

    expect(getByText("未達 −20").parentElement?.textContent).toBe("80未達 −20")
    expect(getByText("達成 +20").parentElement?.textContent).toBe("達成 +20120")
    expect(
      [...container.querySelectorAll("svg[data-gauge] text")].map((text) => text.textContent),
    ).not.toContain("80")
  })

  it("向きの欄が無い古い bullet は、印を出さずに図を描く", () => {
    const { container } = render(<FenceFigure language="bullet" spec={bulletSpec({})} />)

    expect(container.querySelector("svg[data-gauge='bullet']")).not.toBeNull()
    expect(container.textContent).toContain("目標 100")
    expect(container.textContent).not.toMatch(/達成|未達/u)
  })

  it("mermaid の枠は、mermaid の自動実行の対象（`.mermaid`）に当たらない", () => {
    const { container } = render(<FenceFigure language="mermaid" spec={SPECS.mermaid} />)
    const frame = container.querySelector("pre.mermaid-figure")
    const autoRunTargets = container.querySelectorAll(".mermaid")

    expect(frame).not.toBeNull()
    expect(autoRunTargets).toHaveLength(0)
  })

  it("図の言語だけを見分ける", () => {
    expect(LANGUAGES.every((language) => isFenceFigureLanguage(language))).toBe(true)
    expect(["ts", "text", ""].filter((language) => isFenceFigureLanguage(language))).toEqual([])
  })
})
