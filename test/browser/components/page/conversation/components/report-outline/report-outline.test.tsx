import { cleanup, render, screen } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"

import {
  useReportOutline,
  type ReportOutlineProps,
} from "../../../../../../../src/browser/components/page/conversation/components/report-outline/hooks/use-report-outline.ts"
import { PresentationalReportOutline } from "../../../../../../../src/browser/components/page/conversation/components/report-outline/presentational-report-outline.tsx"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

/** 列は左の列、本文はメインビューに置くので、本文の器を `contentRef` で結んだ兄弟として描く。 */
function Outline(props: {
  readonly turns: ReportOutlineProps["turns"]
  readonly readingTurnId: number
  readonly children: ReactNode
}): ReactElement {
  const { contentRef, ...model } = useReportOutline({
    turns: props.turns,
    readingTurnId: props.readingTurnId,
    folded: false,
    onSelectTurn: () => undefined,
  })
  return (
    <>
      <PresentationalReportOutline
        {...model}
        contentRef={contentRef}
        side="turns"
        onSelectSide={() => undefined}
        sessionCount={0}
        sessionBody={undefined}
        hiddenTurnCount={0}
      />
      <div ref={contentRef}>{props.children}</div>
    </>
  )
}

describe("やり取りの列のやり取りの行", () => {
  it("補足メッセージのあるやり取りの行にだけ、2行目の「脇 n」と読み上げの件数を添える", () => {
    render(
      <Outline
        turns={[
          {
            id: 0,
            title: "架空の前の依頼",
            result: "done",
            asideCount: 0,
            headedSectionIds: [],
            report: { kind: "none" },
          },
          {
            id: 1,
            title: "架空の委譲の依頼",
            result: "working",
            asideCount: 2,
            headedSectionIds: [],
            report: { kind: "none" },
          },
        ]}
        readingTurnId={1}
      >
        <p>架空の本文</p>
      </Outline>,
    )

    expect(screen.getByText("脇 2")).toBeTruthy()
    expect(screen.queryByText(/脇 0/)).toBeNull()
    expect(
      screen.getByRole("button", { name: /架空の委譲の依頼（補足メッセージ 2件）/ }).textContent,
    ).toContain("脇 2")
  })
})

describe("やり取りの列のレポートの行と見出しの行", () => {
  it("行は data-level と title を持ち、現在地の行だけが aria-current=location を持つ", () => {
    render(
      <PresentationalReportOutline
        turnRows={[
          {
            id: 0,
            title: "架空の依頼",
            result: "done",
            asideCount: 0,
            headedSectionIds: [],
            report: { kind: "none" },
            isActive: true,
          },
        ]}
        onSelectTurn={() => undefined}
        reportRow={{ kind: "shown", label: "final", title: "架空の題", isActive: false }}
        onSelectReport={() => undefined}
        rows={[
          {
            level: "section",
            text: "架空の節",
            headingIndex: 0,
            isActive: false,
            inActiveSection: true,
          },
          {
            level: "sub",
            text: "架空の小節",
            headingIndex: 1,
            isActive: true,
            inActiveSection: true,
          },
        ]}
        contentRef={{ current: null }}
        navRef={{ current: null }}
        listRef={{ current: null }}
        onNavKeyDown={() => undefined}
        onSelect={() => undefined}
        collapsed={false}
        onToggleCollapse={() => undefined}
        side="turns"
        onSelectSide={() => undefined}
        sessionCount={0}
        sessionBody={undefined}
        hiddenTurnCount={0}
      />,
    )

    const rows = [...document.querySelectorAll("button[data-level]")]
    expect(
      rows.map((row) => [
        row.getAttribute("data-level"),
        row.getAttribute("title"),
        row.getAttribute("aria-current"),
      ]),
    ).toEqual([
      ["report", "架空の題\nレポートの見出しへは { } キー", null],
      ["section", "架空の節", null],
      ["sub", "架空の小節", "location"],
    ])
  })
})
