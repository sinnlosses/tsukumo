import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  ShareBar,
  type ShareBarProps,
} from "../../../../../src/browser/components/ui/share-bar/share-bar.tsx"

const BASE_PROPS = {
  segments: [
    { tone: "ng", count: 2 },
    { tone: "warn", count: 1 },
    { tone: "neutral", count: 0 },
  ],
  label: "架空の割合",
  className: "",
} satisfies ShareBarProps

function segmentsOf(props: ShareBarProps): readonly HTMLElement[] {
  render(<ShareBar {...props} />)
  return [...screen.getByRole("img", { name: props.label }).children].filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  )
}

describe("ShareBar", () => {
  it("0 件の区間は描かず、残りを渡した順に tone と件数で出す", () => {
    const segments = segmentsOf(BASE_PROPS)

    expect(segments.map((segment) => segment.dataset["tone"])).toEqual(["ng", "warn"])
    expect(segments.map((segment) => segment.style.getPropertyValue("--share-count"))).toEqual([
      "2",
      "1",
    ])
  })

  it("読み上げの文を img の名前に出す", () => {
    render(<ShareBar {...BASE_PROPS} />)

    expect(screen.getByRole("img", { name: "架空の割合" })).toBeTruthy()
  })
})
