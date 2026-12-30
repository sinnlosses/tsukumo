import { render } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { reportExport } from "../../../../src/browser/features/report/report-export-copy.ts"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { regionsOfParts } from "../../../fixture/report-region.ts"
import { INTERACTIVE, reportParts } from "../../../fixture/table-report-part.ts"

beforeAll(async () => {
  await loadMarkdown()
})

const LONG = "架空の常駐のサーバを完成させて、全部のセッションを1つに載せる長い文"

describe("表の書き出し", () => {
  it("縦に並べる表の写しは、見出しの行のボタンを落とし、値ごとの列の名前を残す", () => {
    const { container } = render(
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        body={regionsOfParts(
          reportParts(
            { ...INTERACTIVE, columns: ["架空の名", "症状", "原因"], rows: [["甲", LONG, LONG]] },
            false,
          ),
        )}
      />,
    )
    expect(container.querySelectorAll("thead button")).toHaveLength(3)

    const copy = document.createElement("div")
    copy.innerHTML = reportExport(container).html

    expect(copy.querySelectorAll("thead button")).toHaveLength(0)
    expect(Array.from(copy.querySelectorAll("tbody td"), (cell) => cell.textContent)).toEqual([
      "甲",
      `症状${LONG}`,
      `原因${LONG}`,
    ])
  })
})
