import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Toc } from "../../../../../../../src/browser/components/page/achievement/components/diary-book/toc.tsx"
import type { DiaryBookTocMonth } from "../../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import { dateKey } from "../../../../../../fixture/date-key.ts"

afterEach(() => {
  cleanup()
})

const MONTHS: readonly DiaryBookTocMonth[] = [
  {
    heading: "2026年9月",
    days: [
      { date: dateKey("2026-09-22"), label: "9月22日（火）", name: "架空の名前の日" },
      { date: dateKey("2026-09-21"), label: "9月21日（月）" },
    ],
  },
]

describe("Toc の名前", () => {
  it("名前のある行は日付と曜日に続けて名前を出し、無い行は字が label だけ", () => {
    render(<Toc months={MONTHS} onSelect={() => {}} />)

    const named = screen.getByRole("button", { name: /9月22日（火）/ })
    expect(named.textContent).toBe("9月22日（火）架空の名前の日")
    expect(screen.getByRole("button", { name: /9月21日（月）/ }).textContent).toBe("9月21日（月）")
  })

  it("しおりのタスク ID を出さない", () => {
    render(<Toc months={MONTHS} onSelect={() => {}} />)

    expect(screen.queryByText(/架空-\d/)).toBeNull()
  })

  it("行を押すとその日が選ばれる", () => {
    const onSelect = vi.fn<(date: string) => void>()
    render(<Toc months={MONTHS} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole("button", { name: /9月22日（火）/ }))

    expect(onSelect).toHaveBeenCalledWith("2026-09-22")
  })
})
