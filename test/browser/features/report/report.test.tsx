import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import type { MainViewReportBody } from "../../../../src/browser/domain/main-view/main-view-shape.ts"
import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { noRootA2ui } from "../../../fixture/main-view-entry.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

function markdownBody(markdown: string): MainViewReportBody {
  return { kind: "markdown", markdown }
}

function paragraphTexts(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll("p")].map((paragraph) => paragraph.textContent)
}

describe("Report（空行で塊に割る）", () => {
  it("最初の描画では、すべての塊を1回ずつ描く", () => {
    const { container } = render(
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        body={markdownBody("固定の段落\n\n可変の段落1")}
      />,
    )

    expect(paragraphTexts(container)).toEqual(["固定の段落", "可変の段落1"])
  })

  it("同じ文字列の塊が2つあっても key の警告が出ない", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)

    const { container } = render(
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        body={markdownBody("同じ段落\n\n同じ段落")}
      />,
    )

    expect(paragraphTexts(container)).toEqual(["同じ段落", "同じ段落"])
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })
})

describe("Report（紙に次の一手を出さない）", () => {
  it("最新の最終レポートとして描いても、紙に次の一手の group は無い", () => {
    render(
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        favorPressable
        body={{ kind: "regions", sections: [], a2ui: noRootA2ui() }}
      />,
    )

    expect(screen.queryByRole("group", { name: "次の一手" })).toBeNull()
  })
})
