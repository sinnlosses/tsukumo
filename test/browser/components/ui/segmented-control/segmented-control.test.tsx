import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SegmentedControl } from "../../../../../src/browser/components/ui/segmented-control/segmented-control.tsx"

afterEach(() => {
  cleanup()
})

const ITEMS = [
  { value: "a", label: "ダミーA", icon: <span data-testid="dummy-icon">印</span> },
  { value: "b", label: "ダミーB" },
] as const

describe("SegmentedControl", () => {
  it("選んでいる値の項目だけが aria-checked の radio になる", () => {
    render(
      <SegmentedControl label="ダミー" value="b" items={ITEMS} onChange={vi.fn<() => void>()} />,
    )

    expect(screen.getByRole("radiogroup", { name: "ダミー" })).toBeTruthy()
    expect(screen.getByRole("radio", { name: /ダミーB/ }).getAttribute("aria-checked")).toBe("true")
    expect(screen.getByRole("radio", { name: /ダミーA/ }).getAttribute("aria-checked")).toBe(
      "false",
    )
  })

  it("別の項目を押すとその value で onChange が呼ばれる", () => {
    const onChange = vi.fn<(value: "a" | "b") => void>()
    render(<SegmentedControl label="ダミー" value="b" items={ITEMS} onChange={onChange} />)

    fireEvent.click(screen.getByRole("radio", { name: /ダミーA/ }))

    expect(onChange).toHaveBeenCalledWith("a")
  })

  it("size を渡しても項目と選びは同じに出る", () => {
    render(
      <SegmentedControl
        label="ダミー"
        size="sm"
        value="a"
        items={ITEMS}
        onChange={vi.fn<() => void>()}
      />,
    )

    expect(screen.getByRole("radio", { name: /ダミーA/ }).getAttribute("aria-checked")).toBe("true")
  })

  it("disabled のとき別の項目を押しても onChange は呼ばれない", () => {
    const onChange = vi.fn<(value: "a" | "b") => void>()
    render(<SegmentedControl label="ダミー" value="b" items={ITEMS} onChange={onChange} disabled />)

    fireEvent.click(screen.getByRole("radio", { name: /ダミーA/ }))

    expect(onChange).not.toHaveBeenCalled()
  })

  it("icon が項目の中に出る", () => {
    render(
      <SegmentedControl label="ダミー" value="b" items={ITEMS} onChange={vi.fn<() => void>()} />,
    )

    const radio = screen.getByRole("radio", { name: /ダミーA/ })
    expect(radio.contains(screen.getByTestId("dummy-icon"))).toBe(true)
  })

  it("count を渡した項目は件数を data-count に持ち、名前の字に混ぜない。渡さない項目は data-count を持たない", () => {
    render(
      <SegmentedControl
        label="ダミー"
        value="b"
        items={[
          { value: "a", label: "ダミーA", count: 0 },
          { value: "b", label: "ダミーB" },
        ]}
        onChange={vi.fn<() => void>()}
      />,
    )

    const counted = screen.getByRole("radio", { name: /ダミーA/ })
    expect(counted.getAttribute("data-count")).toBe("0")
    expect(counted.textContent).toBe("ダミーA")
    expect(screen.getByRole("radio", { name: /ダミーB/ }).getAttribute("data-count")).toBeNull()
  })

  it("tone と count を両方持つ項目は両方が効く。どちらも持たない項目には付かない", () => {
    render(
      <SegmentedControl
        label="ダミー"
        value="a"
        items={[
          { value: "a", label: "ダミーA", tone: "ng", count: 2 },
          { value: "b", label: "ダミーB" },
        ]}
        onChange={vi.fn<() => void>()}
      />,
    )

    const both = screen.getByRole("radio", { name: /ダミーA/ })
    expect(both.getAttribute("data-tone")).toBe("ng")
    expect(both.getAttribute("data-count")).toBe("2")
    expect(both.classList.contains("toned")).toBe(true)
    expect(both.classList.contains("counted")).toBe(true)
    expect(screen.getByRole("radio", { name: /ダミーB/ }).getAttribute("data-tone")).toBeNull()
  })
})
