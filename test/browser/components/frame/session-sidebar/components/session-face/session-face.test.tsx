import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  SessionFace,
  type SessionFaceProps,
} from "../../../../../../../src/browser/components/frame/session-sidebar/components/session-face/session-face.tsx"

afterEach(() => {
  cleanup()
})

function renderFace(patch: Partial<SessionFaceProps>): HTMLElement {
  const { container } = render(
    <SessionFace status="working" segments={[]} face={{}} number={3} {...patch} />,
  )
  const face = container.querySelector<HTMLElement>("[data-status]")
  if (face === null) {
    throw new Error("顔の器が無い")
  }
  return face
}

describe("SessionFace", () => {
  it("状態を器に、番号を札に出す", () => {
    const face = renderFace({ status: "failed" })

    expect(face.dataset["status"]).toBe("failed")
    expect(face.textContent).toBe("3")
  })

  it("画像の無いキャラクターだけ、名前の全体で読める代わりの顔を出す", () => {
    renderFace({ face: { alt: "架空の 精霊" } })
    expect(screen.getByRole("img", { name: "架空の 精霊" }).tagName).not.toBe("IMG")
    cleanup()

    renderFace({ face: { alt: "架空の 精霊", url: "/character/a/f.png" } })
    expect(screen.getByRole("img", { name: "架空の 精霊" }).tagName).toBe("IMG")
    cleanup()

    renderFace({})
    expect(screen.queryByRole("img")).toBeNull()
  })
})
