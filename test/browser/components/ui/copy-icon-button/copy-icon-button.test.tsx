import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { CopyIconButton } from "../../../../../src/browser/components/ui/copy-icon-button/copy-icon-button.tsx"

/** `navigator.clipboard` は happy-dom に無いので、書けば成功する偽物に差し替える。 */
beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: () => Promise.resolve() },
    configurable: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
})

function buttonName(): string | null {
  return screen.getByRole("button").getAttribute("aria-label")
}

async function press(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button"))
    await vi.advanceTimersByTimeAsync(0)
  })
}

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe("CopyIconButton", () => {
  it("写すとボタンの名前がしばらく「コピーしました」に変わり、やがて「コピー」に戻る", async () => {
    render(<CopyIconButton text="架空の文" />)

    expect(buttonName()).toBe("コピー")
    await press()
    expect(buttonName()).toBe("コピーしました")

    await wait(5000)
    expect(buttonName()).toBe("コピー")
  })

  it("印が消える前に押し直すと、前に押したぶんの時間では消えない", async () => {
    render(<CopyIconButton text="架空の文" />)

    await press()
    await wait(1200)
    await press()
    await wait(1200)
    expect(buttonName()).not.toBe("コピー")
  })
})
