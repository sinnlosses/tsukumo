import { cleanup, fireEvent, render, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useNavDrawer } from "../../../../../src/browser/stores/nav-drawer.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../phone-width.ts"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"
import { openSettingsFace } from "./workflow-face.tsx"

// 設定の「見た目」の面のテーマの札と、いつも開いた「カスタムの色」。

const COLOR_TOKENS = ["--ground", "--surface", "--ink"] as const

let themeStyleElement: HTMLStyleElement | undefined

beforeEach(() => {
  stubPhoneWidth(true)
  // `:root` の既定（readCurrentColor が jsdom の :root のスタイルを読むので、読む先を疑似的に用意する）。
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent =
    ":root { --ground: #191720; --surface: #221f2b; --ink: #e8e3ea; --ink-bright: #f7f6f8; }"
  document.head.appendChild(themeStyleElement)
})

afterEach(() => {
  themeStyleElement?.remove()
  themeStyleElement = undefined
  cleanup()
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  window.location.hash = ""
  localStorage.clear()
  for (const name of COLOR_TOKENS) {
    document.documentElement.style.removeProperty(name)
  }
})

function openLookFace(): HTMLElement {
  putSession(INITIAL_SESSION_STATE, () => undefined)
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
  return openSettingsFace("見た目")
}

function readToken(name: string): string {
  return document.documentElement.style.getPropertyValue(name)
}

function isBefore(earlier: Node, later: Node): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

describe("設定の見た目のテーマ", () => {
  it("札を押すと3色がその組になり、押した札が選んだ状態になる", () => {
    const dialog = openLookFace()
    const night = within(dialog).getByRole("button", { name: "夜（既定）" })
    expect(night.getAttribute("aria-pressed")).toBe("true")

    const dusk = within(dialog).getByRole("button", { name: "宵" })
    fireEvent.click(dusk)

    expect(readToken("--ground")).toBe("#141a26")
    expect(readToken("--surface")).toBe("#1d2534")
    expect(readToken("--ink")).toBe("#e2e8f2")
    expect(dusk.getAttribute("aria-pressed")).toBe("true")
    expect(night.getAttribute("aria-pressed")).toBe("false")
  })

  it("カスタムの色は畳まずに、地・領域・字の3色の入力を出す", () => {
    const dialog = openLookFace()

    expect(dialog.querySelector("details")).toBeNull()
    const custom = within(dialog).getByRole("group", { name: /^カスタムの色/u })
    expect(within(custom).getByLabelText("地の色")).toBeDefined()
  })

  it("どの組とも違う色にすると、札はどれも選ばれない", () => {
    const dialog = openLookFace()

    fireEvent.change(within(dialog).getByLabelText("地の色"), { target: { value: "#101010" } })

    const presets = within(dialog).getByRole("group", { name: "テーマ" })
    for (const preset of within(presets).getAllByRole("button")) {
      expect(preset.getAttribute("aria-pressed")).toBe("false")
    }
  })

  it("字の色と同じ地の色を断った理由は、地の色の行のすぐ下に出る", () => {
    const dialog = openLookFace()
    const ground = within(dialog).getByLabelText("地の色")

    fireEvent.change(ground, { target: { value: "#e8e3ea" } })

    const notice = within(dialog).getByText(/この地の色は使えません/u)
    expect(isBefore(ground, notice)).toBe(true)
    expect(isBefore(notice, within(dialog).getByLabelText("領域の色"))).toBe(true)
  })

  it.each([
    ["地の色", "領域の色", /この地の色は使えません/u],
    ["領域の色", "字の色", /この領域の色は使えません/u],
  ] as const)(
    "%s を白にして固定の明るい字が読めないと断った理由は、その行のすぐ下に出る",
    (label, nextLabel, text) => {
      const dialog = openLookFace()
      const input = within(dialog).getByLabelText(label)

      fireEvent.change(input, { target: { value: "#ffffff" } })

      const notice = within(dialog).getByText(
        /見出しなどの明るい字（変えられない色）との差が足りず/u,
      )
      expect(notice.textContent).toMatch(text)
      expect(isBefore(input, notice)).toBe(true)
      expect(isBefore(notice, within(dialog).getByLabelText(nextLabel))).toBe(true)
    },
  )

  it("地の色と同じ字の色を断った理由は、字の色の行のすぐ下に出る", () => {
    const dialog = openLookFace()
    const ink = within(dialog).getByLabelText("字の色")

    fireEvent.change(ink, { target: { value: "#191720" } })

    const notice = within(dialog).getByText(/この字の色は使えません/u)
    expect(isBefore(ink, notice)).toBe(true)
    expect(isBefore(notice, within(dialog).getByRole("slider", { name: "背景の暗さ" }))).toBe(true)
  })

  it("初回の説明のボタンはナビの下端にあり、見た目の面には無い", () => {
    const dialog = openLookFace()

    const nav = within(dialog).getByRole("navigation", { name: "設定の項目" })
    expect(within(nav).getByRole("button", { name: "初回の説明をもう一度出す" })).toBeDefined()
    const face = within(dialog).getByRole("region", { name: "見た目" })
    expect(within(face).queryByRole("button", { name: "初回の説明をもう一度出す" })).toBeNull()
  })
})
