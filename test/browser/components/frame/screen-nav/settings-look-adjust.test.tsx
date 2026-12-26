import { act, cleanup, fireEvent, render, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useFirstNoteSeen } from "../../../../../src/browser/stores/first-note-seen.ts"
import { useNavDrawer } from "../../../../../src/browser/stores/nav-drawer.ts"
import {
  BUILTIN_GEAR_PREFERENCES,
  type AppearanceAdjust,
} from "../../../../../src/shared/session/gear-preference.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { characterInfo } from "../../../../fixture/character.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import {
  echoGearPreference,
  putSession,
  putState,
  stateWith,
  type CommandSpy,
  type SentCommand,
} from "../../../session-store.ts"
import { openSettingsFace } from "./workflow-face.tsx"

// 設定の「見た目」の面の、背景の暗さ・パネルのぼかし・パネルの濃さの範囲入力。

const ROOT_TOKENS = [
  "--character-background-veil-user",
  "--panel-blur-user",
  "--panel-fill-user",
] as const

afterEach(() => {
  cleanup()
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  window.location.hash = ""
  localStorage.clear()
  useFirstNoteSeen.setState({ seen: [] })
  for (const name of ROOT_TOKENS) {
    document.documentElement.style.removeProperty(name)
  }
})

function openLookFace(
  sent: SentCommand[] = [],
  appearanceAdjust: AppearanceAdjust = BUILTIN_GEAR_PREFERENCES.appearanceAdjust,
  spy: CommandSpy = echoGearPreference(sent),
): HTMLElement {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      gearPreferences: { ...BUILTIN_GEAR_PREFERENCES, appearanceAdjust },
    },
    spy,
  )
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
  return openSettingsFace("見た目")
}

function slider(dialog: HTMLElement, name: string): HTMLElement {
  return within(dialog).getByRole("slider", { name })
}

function sliderValue(dialog: HTMLElement, name: string): number {
  return Number(slider(dialog, name).getAttribute("aria-valuenow"))
}

/** 矢印キーを刻みの数だけ押して、`target` まで動かす（刻みは 1）。 */
function moveTo(dialog: HTMLElement, name: string, target: number): void {
  const key = target > sliderValue(dialog, name) ? "ArrowRight" : "ArrowLeft"
  while (sliderValue(dialog, name) !== target) {
    fireEvent.keyDown(slider(dialog, name), { key })
  }
}

function rootToken(name: string): string {
  return document.documentElement.style.getPropertyValue(name)
}

describe("設定の歯車（初回の説明）", () => {
  it("「初回の説明をもう一度出す」で、見た説明の記憶が消える", () => {
    useFirstNoteSeen.getState().markSeen("inquiry-terms")
    const dialog = openLookFace()
    expect(useFirstNoteSeen.getState().seen).toEqual(["inquiry-terms"])

    fireEvent.click(within(dialog).getByRole("button", { name: "初回の説明をもう一度出す" }))

    expect(useFirstNoteSeen.getState().seen).toEqual([])
    expect(JSON.parse(localStorage.getItem("tsukumo-first-note-seen:v1") ?? "null")).toEqual([])
  })
})

describe("設定の歯車（サイドバーの幅）", () => {
  it("群「セッションのサイドバー」に範囲入力があり、動かすと幅を覚えさせ、「既定に戻す」で320pxへ戻る", () => {
    const sent: SentCommand[] = []
    const dialog = openLookFace(sent)

    expect(within(dialog).getByRole("group", { name: "セッションのサイドバー" })).toBeTruthy()
    const attrs = ["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((attr) =>
      slider(dialog, "サイドバーの幅").getAttribute(attr),
    )
    expect(attrs).toEqual(["240", "480", "320"])
    expect(within(dialog).getByText("320px")).toBeTruthy()

    fireEvent.keyDown(slider(dialog, "サイドバーの幅"), { key: "ArrowRight" })

    expect(sent.at(-1)).toEqual({
      procedure: "session.setGearPreference",
      field: "hubListWidth",
      value: 328,
    })

    fireEvent.click(within(dialog).getByRole("button", { name: /^このページを既定に戻す/u }))
    expect(sent.at(-1)).toEqual({
      procedure: "session.setGearPreference",
      field: "hubListWidth",
      value: 320,
    })
  })
})

describe("設定の歯車（見た目の調整）", () => {
  it("3つの範囲入力が名前つきで、範囲と既定の位置を持つ", () => {
    const dialog = openLookFace()

    const attrs = (name: string) =>
      ["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((attr) =>
        slider(dialog, name).getAttribute(attr),
      )

    expect(attrs("背景の暗さ").slice(0, 2)).toEqual(["70", "100"])
    expect(attrs("パネルのぼかし")).toEqual(["0", "24", "12"])
    expect(attrs("パネルの濃さ")).toEqual(["20", "90", "45"])
    expect(within(dialog).getByText("75%（パックの値）")).toBeTruthy()
  })

  it("動かすと値が documentElement のトークンに出て、3つ揃えた値を覚えさせる", () => {
    const sent: SentCommand[] = []
    const dialog = openLookFace(sent)

    moveTo(dialog, "背景の暗さ", 90)
    moveTo(dialog, "パネルのぼかし", 0)
    moveTo(dialog, "パネルの濃さ", 70)

    expect([
      rootToken("--character-background-veil-user"),
      rootToken("--panel-blur-user"),
      rootToken("--panel-fill-user"),
    ]).toEqual(["0.9", "0px", "70%"])
    expect(sent.at(-1)).toEqual({
      procedure: "session.setGearPreference",
      field: "appearanceAdjust",
      value: { veil: 0.9, blur: 0, fill: 70 },
    })
    expect(within(dialog).queryByText(/パックの値/)).toBeNull()
  })

  it("覚えた値が届く前に続けて動かしても、前に動かした値を消さずに覚えさせる", () => {
    const sent: SentCommand[] = []
    const dialog = openLookFace(sent, BUILTIN_GEAR_PREFERENCES.appearanceAdjust, (command) => {
      sent.push(command)
    })

    moveTo(dialog, "背景の暗さ", 90)
    moveTo(dialog, "パネルのぼかし", 18)
    moveTo(dialog, "パネルの濃さ", 70)

    expect(sent.at(-1)).toEqual({
      procedure: "session.setGearPreference",
      field: "appearanceAdjust",
      value: { veil: 0.9, blur: 18, fill: 70 },
    })
  })

  it("既定に戻すと、背景の暗さのトークンが外れてパックの値へ戻る", () => {
    const dialog = openLookFace()
    moveTo(dialog, "背景の暗さ", 90)
    moveTo(dialog, "パネルのぼかし", 20)

    fireEvent.click(within(dialog).getByRole("button", { name: /^このページを既定に戻す/u }))

    expect(rootToken("--character-background-veil-user")).toBe("")
    expect(rootToken("--panel-blur-user")).toBe("12px")
    expect(sliderValue(dialog, "パネルのぼかし")).toBe(12)
    expect(within(dialog).getByText("75%（パックの値）")).toBeTruthy()
  })

  it("動かしていない間は、いま効いているパックの暗さを読み出しと操作子に出す", () => {
    const dialog = openLookFace()
    expect(within(dialog).getByText("75%（パックの値）")).toBeTruthy()

    act(() => {
      putState(
        stateWith({
          character: characterInfo({
            background: { image: "/character/fictional/bg.png", veil: 0.9 },
          }),
        }),
      )
    })

    expect(within(dialog).getByText("90%（パックの値）")).toBeTruthy()
    expect(sliderValue(dialog, "背景の暗さ")).toBe(90)
  })

  it("覚えた値で開くと、操作子がその値を出す", () => {
    const dialog = openLookFace([], { veil: 0.85, blur: 16, fill: 30 })

    expect([
      sliderValue(dialog, "背景の暗さ"),
      sliderValue(dialog, "パネルのぼかし"),
      sliderValue(dialog, "パネルの濃さ"),
    ]).toEqual([85, 16, 30])
  })
})
