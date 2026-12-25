import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  RowButton,
  type RowButtonProps,
} from "../../../../../src/browser/components/ui/row-button/row-button.tsx"

const BASE_PROPS = {
  hover: "self",
  className: "",
  onClick: () => {},
} satisfies Omit<RowButtonProps, "children">

function renderRow(props: Omit<RowButtonProps, "children">): HTMLElement {
  render(<RowButton {...props}>架空の行</RowButton>)
  return screen.getByRole("button", { name: "架空の行" })
}

/** 行を押し、`onClick` が呼ばれた時点のフォーカスの位置を返す。 */
function focusedAtClick(disclosure?: RowButtonProps["disclosure"]): {
  readonly row: HTMLElement
  readonly focused: readonly (Element | undefined)[]
} {
  const onClick = vi.fn<() => Element | undefined>(() => document.activeElement ?? undefined)
  const row = renderRow({ ...BASE_PROPS, disclosure, onClick })
  fireEvent.click(row)
  return { row, focused: onClick.mock.results.map((result) => result.value) }
}

describe("RowButton", () => {
  it('disabled のときは aria-disabled="true" で、フォーカスは残り、押しても onClick を呼ばない', () => {
    const onClick = vi.fn<() => void>()
    const row = renderRow({ ...BASE_PROPS, disabled: true, onClick })

    row.focus()
    fireEvent.click(row)

    expect(row.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(row)
    expect(onClick).not.toHaveBeenCalled()
  })

  it.each([
    { kind: "sheet", expanded: false, controls: "dummy-sheet" },
    { kind: "opener" },
  ] as const)(
    "disclosure: $kind は、面を開く前に戻り先として行へフォーカスを置く",
    (disclosure) => {
      const { row, focused } = focusedAtClick(disclosure)
      expect(focused).toEqual([row])
    },
  )

  it.each([
    { name: "expander", disclosure: { kind: "expander", expanded: false } },
    { name: "省略", disclosure: undefined },
  ] as const)("disclosure: $name は、押してもフォーカスを動かさない", ({ disclosure }) => {
    const { focused } = focusedAtClick(disclosure)
    expect(focused).toEqual([document.body])
  })

  it("disclosure: sheet の aria-controls は、開いているあいだだけ付く", () => {
    const sheet = (expanded: boolean): RowButtonProps["disclosure"] => ({
      kind: "sheet",
      expanded,
      controls: "dummy-sheet",
    })
    const { rerender } = render(
      <RowButton {...BASE_PROPS} disclosure={sheet(false)}>
        架空の行
      </RowButton>,
    )
    const row = screen.getByRole("button", { name: "架空の行" })
    expect(row.getAttribute("aria-expanded")).toBe("false")
    expect(row.hasAttribute("aria-controls")).toBe(false)

    rerender(
      <RowButton {...BASE_PROPS} disclosure={sheet(true)}>
        架空の行
      </RowButton>,
    )
    expect(row.getAttribute("aria-expanded")).toBe("true")
    expect(row.getAttribute("aria-controls")).toBe("dummy-sheet")

    rerender(
      <RowButton {...BASE_PROPS} disclosure={sheet(false)}>
        架空の行
      </RowButton>,
    )
    expect(row.hasAttribute("aria-controls")).toBe(false)
  })
})
