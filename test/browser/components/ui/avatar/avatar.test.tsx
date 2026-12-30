import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Avatar } from "../../../../../src/browser/components/ui/avatar/avatar.tsx"

afterEach(() => {
  cleanup()
})

describe("Avatar", () => {
  it("読み上げの名前は頭の1字でなく名前の全体で、Tab で止まらない", () => {
    render(<Avatar name="架空の 精霊" />)

    expect(screen.getByRole("img", { name: "架空の 精霊" }).tabIndex).toBe(-1)
  })
})
