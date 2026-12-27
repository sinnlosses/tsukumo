import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { StatusIcon } from "../../../../../src/browser/components/ui/status-icon/status-icon.tsx"

describe("StatusIcon", () => {
  it.each(["ok", "warn", "ng", "na"] as const)("%s は label を名前に持つ画像になる", (status) => {
    render(<StatusIcon status={status} label={`dummy-${status}`} />)
    expect(screen.getByRole("img", { name: `dummy-${status}` })).toBeTruthy()
  })
})
