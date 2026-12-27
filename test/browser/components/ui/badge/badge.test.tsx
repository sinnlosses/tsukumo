import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Badge, type BadgeProps } from "../../../../../src/browser/components/ui/badge/badge.tsx"
import { typedElement } from "../../../../typed-element.ts"

afterEach(() => {
  cleanup()
})

const BASE_PROPS = {
  tone: "neutral",
  className: "",
} satisfies Omit<BadgeProps, "children">

function renderedBadge(props: Omit<BadgeProps, "children">): HTMLElement {
  render(<Badge {...props}>dummy-label</Badge>)
  // Astryx の `Badge` は字を内側の span に入れるので、`data-*` と `className` が付く外側を返す。
  return typedElement(screen.getByText("dummy-label").parentElement, HTMLElement, "印")
}

describe("Badge", () => {
  it.each([
    "neutral",
    "ok",
    "warn",
    "ng",
    "accent",
    "emphasis",
    "outline-emphasis",
    "outline-neutral",
  ] as const)("tone: %s を data-tone に出す", (tone) => {
    expect(renderedBadge({ ...BASE_PROPS, tone }).dataset["tone"]).toBe(tone)
  })

  it("tone: outline-emphasis はテーマの CSS が枠線を引く variant を data-variant に出す", () => {
    expect(renderedBadge({ ...BASE_PROPS, tone: "outline-emphasis" }).dataset["variant"]).toBe(
      "outline-emphasis",
    )
  })
})
