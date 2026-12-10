import { within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  dialog,
  groupedView,
  renderWorkflowFace,
  stepList,
  stepsView,
  tearDownWorkflowFace,
} from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面の群。サーバが配った設定のセクションの順に、見出しのあるものを群で束ねる。

afterEach(tearDownWorkflowFace)

function group(name: string, description?: string): HTMLElement {
  return within(dialog()).getByRole("group", { name, description })
}

function precedes(earlier: HTMLElement, later: HTMLElement): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

describe("設定のダイアログの「ワークフロー」の面（群）", () => {
  it("群を配られた順に、見出しの名前と注で出し、欄をその群の中に置く", async () => {
    renderWorkflowFace(() => rpcOutput(groupedView({ flow: "script", steps: ["架空:甲"] })))
    await stepList()

    const steps = group("架空の進め方", "架空の進め方の注")
    const checks = group("架空の検査", "架空の検査の注")
    const fixed = group("架空の固定値")

    expect(precedes(steps, checks)).toBe(true)
    expect(precedes(checks, fixed)).toBe(true)
    expect(within(steps).getByRole("heading", { level: 3 }).textContent).toBe("架空の進め方")
    expect(steps.textContent).toContain("架空の流れ")
    expect(steps.textContent).toContain("スキルの並び")
    expect(checks.textContent).toContain("架空のコマンド")
    expect(fixed.textContent).toContain("架空の同期先")
    expect(fixed.textContent).toContain("架空の主ブランチ")
    expect(fixed.getAttribute("aria-describedby")).toBeNull()
  })

  it("見出しの無い設定のセクション1つ（群を返さない tw）は、群で束ねずに欄を置く", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙"])))
    const list = await stepList()

    expect(list.closest('[role="group"]')).toBeNull()
    expect(within(dialog()).queryAllByRole("heading", { level: 3 })).toEqual([])
  })
})
