import { fireEvent } from "@testing-library/react"
import { beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

type ProcedurePart = Extract<A2uiReportComponent, { readonly component: "Procedure" }>
type Step = ProcedurePart["steps"][number]

function step(overrides: Partial<Step> & Pick<Step, "title">): Step {
  return {
    when: "",
    irreversible: false,
    detail: "",
    command: "",
    expected: "",
    failures: [],
    duration: "",
    ...overrides,
  }
}

function drawn(steps: ProcedurePart["steps"]) {
  return renderDirectLeaf({ id: "p", component: "Procedure", steps, fold: "", aside: "" }).container
}

const commandTexts = (container: Element) =>
  [...container.querySelectorAll("li code")].map((code) => code.textContent)

describe("Procedure の部品", () => {
  it("コマンドは1つごとの枠にし、頭の `$ ` を外して `$ ` の無い行も落とさない", () => {
    const container = drawn([
      step({ title: "架空の準備", command: "$ akari init\n\nakari check --all \\\n  --strict" }),
      step({ title: "架空の確認" }),
    ])

    expect(commandTexts(container)).toEqual(["akari init", "akari check --all \\\n  --strict"])
  })

  it("戻り先を押すと、その手順へ送って題を強調する", () => {
    const container = drawn([
      step({ title: "架空の接続" }),
      step({
        title: "架空の確認",
        failures: [
          { symptom: "架空の切断", remedy: "架空の再接続", command: "", backTo: "架空の接続" },
        ],
      }),
    ])
    const first = container.querySelector("ol > li")
    const scrolled = vi.fn<() => void>()
    Object.assign(first ?? {}, { scrollIntoView: scrolled })
    const back = container.querySelector("button")

    expect(back?.textContent).toBe("1架空の接続")
    fireEvent.click(back ?? container)

    expect(scrolled).toHaveBeenCalledOnce()
    const emphasized = first?.querySelector("[data-emphasized]")
    expect(emphasized?.textContent).toBe("架空の接続")

    fireEvent.animationEnd(emphasized ?? container)

    expect(container.querySelector("[data-emphasized]")).toBeNull()
  })

  it("結果と所要は、書いた手順にだけ出す", () => {
    const container = drawn([
      step({ title: "架空の停止", result: "ng", duration: "約3分" }),
      step({ title: "架空の再開" }),
    ])
    const [first, second] = [...container.querySelectorAll("ol > li")]

    expect(first?.textContent).toContain("約3分✕ 失敗")
    expect(second?.textContent).toBe("2架空の再開")
  })
})
