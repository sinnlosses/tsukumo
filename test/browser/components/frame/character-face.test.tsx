import { fireEvent, render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CharacterFace } from "../../../../src/browser/components/frame/character-face.tsx"
import { typedElement } from "../../../typed-element.ts"

const BLANK = <span data-blank="" />

function faceImage(container: HTMLElement): HTMLImageElement {
  return typedElement(container.querySelector("img"), HTMLImageElement, "顔の画")
}

describe("CharacterFace", () => {
  it("顔の絵が読めないと、blank に替える", () => {
    const { container } = render(
      <CharacterFace url="/character/face.png" alt="架空の精霊" className="" blank={BLANK} />,
    )

    fireEvent.error(faceImage(container))

    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("[data-blank]")).not.toBeNull()
  })

  it("blank を省くと、読めないときに何も残さない", () => {
    const { container } = render(
      <CharacterFace url="/character/face.png" alt="架空の精霊" className="" />,
    )

    fireEvent.error(faceImage(container))

    expect(container.childElementCount).toBe(0)
  })

  it("読めなかったあとで url が新しい絵に替わると、その絵を出す", () => {
    const { container, rerender } = render(
      <CharacterFace url="/character/face.png" alt="架空の精霊" className="" blank={BLANK} />,
    )
    fireEvent.error(faceImage(container))

    rerender(
      <CharacterFace url="/character/face.png?v=2" alt="架空の精霊" className="" blank={BLANK} />,
    )

    expect(faceImage(container).getAttribute("src")).toBe("/character/face.png?v=2")
  })
})
