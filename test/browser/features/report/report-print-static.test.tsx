import { act, fireEvent, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { setReportPrinting } from "../../../../src/browser/features/report/report-print-static.ts"
import { numbers, renderAll } from "../../../fixture/report-long.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

function printing(on: boolean): void {
  act(() => {
    setReportPrinting(on)
  })
}

describe("印刷のあいだだけ全部を描く", () => {
  it("畳んだ行と閉じた詳しい中身を開閉の口なしで描き、終わると元の畳みに戻る", () => {
    const root = renderAll()
    const screenBefore = root.outerHTML

    printing(true)

    for (const number of numbers) {
      expect(root.textContent).toContain(`架空の行${number}`)
      expect(root.textContent).toContain(`架空の項目${number}`)
      expect(root.textContent).toContain(`架空の升${number}`)
    }
    expect(root.textContent).toContain("架空の詳細02")
    expect(root.textContent).toContain("架空の詳細11")
    expect(screen.queryByRole("button", { name: /^ほか / })).toBeNull()
    expect(screen.queryByRole("button", { name: /の詳しい中身$/ })).toBeNull()

    printing(false)

    expect(root.outerHTML).toBe(screenBefore)
  })

  it("画面で開いていた詳しい中身は、印刷のあとも開いたまま", () => {
    const root = renderAll()
    fireEvent.click(screen.getByRole("button", { name: "架空の行02の詳しい中身" }))
    const screenBefore = root.outerHTML

    printing(true)
    printing(false)

    expect(root.outerHTML).toBe(screenBefore)
    expect(root.textContent).toContain("架空の詳細02")
  })
})
