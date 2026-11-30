import { cleanup, render, screen } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { Stack, type StackProps } from "../../../../../src/browser/components/ui/stack/stack.tsx"

afterEach(() => {
  cleanup()
})

const BASE_PROPS = {
  element: "div",
  name: { kind: "none" },
  direction: "row",
  gap: "none",
  align: "stretch",
  justify: "start",
  wrap: "nowrap",
  className: "",
} satisfies Omit<StackProps, "children">

/** `Stack` が描く要素を、中の子から辿って取り出す。 */
function renderedElement(props: Omit<StackProps, "children">): Element {
  render(
    <Stack {...props}>
      <span data-testid="stack-child">child</span>
    </Stack>,
  )
  const child = screen.getByTestId("stack-child")
  const parent = child.parentElement
  if (parent === null) {
    throw new Error("Stack が親要素を描いていない")
  }
  return parent
}

describe("Stack", () => {
  it("向きは Astryx の direction へ写る", () => {
    const element = renderedElement({ ...BASE_PROPS, direction: "column" })
    expect(element.getAttribute("data-direction")).toBe("vertical")
  })

  it("element で描く要素を選ぶ", () => {
    const element = renderedElement({ ...BASE_PROPS, element: "section" })
    expect(element.tagName).toBe("SECTION")
  })

  it.each([
    ["none", { kind: "none" }, null, null],
    ["label", { kind: "label", label: "dummy-name" }, "dummy-name", null],
    ["labelledby", { kind: "labelledby", id: "dummy-id" }, null, "dummy-id"],
  ] as const)("name: %s が付ける名前の属性", (_kind, name, label, labelledby) => {
    const element = renderedElement({ ...BASE_PROPS, name })
    expect(element.getAttribute("aria-label")).toBe(label)
    expect(element.getAttribute("aria-labelledby")).toBe(labelledby)
  })

  it("ref に描いた要素が入る", () => {
    const ref = createRef<HTMLElement>()
    const element = renderedElement({ ...BASE_PROPS, ref })
    expect(ref.current === element).toBe(true)
  })
})
