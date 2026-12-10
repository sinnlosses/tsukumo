import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import {
  SETTING_ENTRIES,
  SETTING_FACE_LABEL,
} from "../../../../../src/browser/domain/setting-entry.ts"
import { useNavDrawer } from "../../../../../src/browser/stores/nav-drawer.ts"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import { useSettingsRequest } from "../../../../../src/browser/stores/settings-request.ts"
import {
  BUILTIN_GEAR_PREFERENCES,
  hexColorSchema,
} from "../../../../../src/shared/session/gear-preference.ts"
import type { SessionDefault } from "../../../../../src/shared/session/session-default.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import { typedElement } from "../../../../typed-element.ts"
import { goToHash } from "../../../location-hash.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../phone-width.ts"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession, type CommandSpy, type SentCommand } from "../../../session-store.ts"

// 帯の右端の歯車で開く設定（docs/architecture/screen-design.md「設定の配置先」「画面のナビゲーション」）。
// いまここにある群は「画面の色」・
// 「新しいセッションの既定」・「書き上げる演出の速さ」の3つ。
// 色と演出の速さを覚えるのはサーバ（手続き `session.setGearPreference`）。

const COLOR_TOKENS = ["--ground", "--surface", "--ink"] as const

let themeStyleElement: HTMLStyleElement | undefined

/** 送った手続きのうち、色を覚えさせたものの値。 */
function sentColors(sent: readonly SentCommand[]): readonly unknown[] {
  return sent
    .filter(
      (command) =>
        command.procedure === "session.setGearPreference" && command["field"] === "appearanceColor",
    )
    .map((command) => command["value"])
}

beforeEach(() => {
  stubPhoneWidth(true)
  for (const token of COLOR_TOKENS) {
    document.documentElement.style.removeProperty(token)
  }
  // `:root` の既定（JS 側に16進を持たないので、読む先を疑似的に用意する）。
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent =
    ":root { --ground: #191720; --surface: #221f2b; --ink: #e8e3ea; --ink-bright: #f7f6f8; --accent: #f2b0a0; }"
  document.head.appendChild(themeStyleElement)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSettingsRequest.setState(useSettingsRequest.getInitialState(), true)
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  window.location.hash = ""
  for (const token of COLOR_TOKENS) {
    document.documentElement.style.removeProperty(token)
  }
  themeStyleElement?.remove()
  themeStyleElement = undefined
  // 見ているターンは hash の `turn` を正典にする（`useTurnSelection`）ので、次のテストへ持ち越さない。
  window.location.hash = ""
})

function renderScreenNav(state: Partial<SessionState> = {}, spy: CommandSpy = () => {}): void {
  putSession({ ...INITIAL_SESSION_STATE, ...state }, spy)
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
}

/** 帯（広い画面）にある歯車。 */
function gear(): HTMLElement {
  return typedElement(
    document.querySelector(".screen-nav > .screen-nav-settings .screen-nav-settings-toggle"),
    HTMLElement,
    "帯の歯車",
  )
}

function settingsDialog(): HTMLElement | null {
  return screen.queryByRole("dialog", { name: "設定" })
}

function openedSettingsDialog(): HTMLElement {
  return screen.getByRole("dialog", { name: "設定" })
}

function showFace(name: string): void {
  fireEvent.click(within(openedSettingsDialog()).getByRole("button", { name }))
}

function openFace(name: string): void {
  fireEvent.click(gear())
  if (name !== "見た目") {
    showFace(name)
  }
}

const ROW_NAME = "section .screen-nav-settings-name > :first-child"

function faceLabels(): (string | null)[] {
  return [...openedSettingsDialog().querySelectorAll(ROW_NAME)].map((node) => node.textContent)
}

/** 面の中の操作子。入力欄は名前の `<label for>` が結び、選択の口は同じ行に置く。 */
function controlOf<T extends HTMLElement>(
  label: string,
  ctor: new () => T,
  description: string,
): T {
  const nameNode = typedElement(
    [...openedSettingsDialog().querySelectorAll(ROW_NAME)].find(
      (node) => node.textContent === label,
    ),
    HTMLElement,
    `行の名前「${label}」`,
  )
  const control =
    nameNode instanceof HTMLLabelElement
      ? document.getElementById(nameNode.htmlFor)
      : nameNode.closest(".screen-nav-settings-row")?.querySelector("select")
  return typedElement(control, ctor, description)
}

function colorInput(label: string): HTMLInputElement {
  return controlOf(label, HTMLInputElement, `ラベル「${label}」が結ぶ入力欄`)
}

function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

describe("設定の歯車（帯の右端）", () => {
  it.each([
    [
      "×",
      () =>
        fireEvent.click(
          within(openedSettingsDialog()).getByRole("button", { name: "閉じる（Esc）" }),
        ),
    ],
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
  ])("歯車を押すとダイアログが開き、%s で閉じて歯車へフォーカスが戻る", (_how, close) => {
    renderScreenNav()
    expect(settingsDialog()).toBeNull()

    gear().focus()
    fireEvent.click(gear())
    expect(settingsDialog()).not.toBeNull()

    close()

    expect(settingsDialog()).toBeNull()
    expect(document.activeElement).toBe(gear())
  })

  it("開いたまま戻る・進むで画面が替わると閉じる", () => {
    renderScreenNav()
    fireEvent.click(gear())

    goToHash("#character")

    expect(settingsDialog()).toBeNull()
  })

  it("見ているターンだけが替わる hash では閉じない", () => {
    renderScreenNav()
    fireEvent.click(gear())

    goToHash("#?turn=1")

    expect(settingsDialog()).not.toBeNull()
  })

  it("ダイアログの題「設定」が h1、ページの題「見た目」がその下の h2 として読まれる", () => {
    renderScreenNav()
    fireEvent.click(gear())
    const dialog = openedSettingsDialog()

    expect(within(dialog).getByRole("heading", { level: 1 }).textContent).toBe("設定")
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe("見た目")
  })

  it("初めは「見た目」の面で、地・領域・字の色の3つを出す", () => {
    renderScreenNav()
    fireEvent.click(gear())

    expect(faceLabels()).toEqual([
      "地の色",
      "領域の色",
      "字の色",
      "背景の暗さ",
      "パネルのぼかし",
      "パネルの濃さ",
    ])
  })

  it("ナビは5項目で、選んだ項目が aria-current になり面が替わる", () => {
    renderScreenNav()
    fireEvent.click(gear())
    const dialog = openedSettingsDialog()
    const names = ["見た目", "新しいセッション", "演出", "タスクの実行", "ワークフロー"]

    const current = (): (string | null)[] =>
      names.map((name) => within(dialog).getByRole("button", { name }).getAttribute("aria-current"))

    expect(current()).toEqual(["page", null, null, null, null])

    showFace("新しいセッション")

    expect(current()).toEqual([null, "page", null, null, null])
    expect(faceLabels().slice(0, 4)).toEqual([
      "モデル",
      "effort（考える深さ）",
      "許可モード",
      "図の既定",
    ])

    showFace("演出")

    expect(faceLabels()).toEqual(["書き上げる速さ", "動き", "待ちの一言", "進み具合の催促"])
  })

  it("宣言した行の説明が、そのページに1つずつ出る", () => {
    renderScreenNav()
    fireEvent.click(gear())

    for (const [faceKey, faceLabel] of Object.entries(SETTING_FACE_LABEL)) {
      showFace(faceLabel)
      for (const entry of SETTING_ENTRIES.filter((candidate) => candidate.faceKey === faceKey)) {
        const found = within(openedSettingsDialog()).getAllByText(entry.description)
        expect(found, entry.label).toHaveLength(1)
      }
    }
  })

  it("閉じて開き直すと、最後に見たページで開く", () => {
    renderScreenNav()
    fireEvent.click(gear())
    showFace("演出")
    fireEvent.click(within(openedSettingsDialog()).getByRole("button", { name: "閉じる（Esc）" }))

    fireEvent.click(gear())

    expect(faceLabels()).toEqual(["書き上げる速さ", "動き", "待ちの一言", "進み具合の催促"])
  })

  it("色を変えると documentElement へすぐ反映し、少し待つと覚えさせる", async () => {
    const sent: SentCommand[] = []
    renderScreenNav({}, (command) => {
      sent.push(command)
    })
    fireEvent.click(gear())

    fireEvent.change(colorInput("地の色"), { target: { value: "#101010" } })

    expect(readToken("--ground")).toBe("#101010")
    expect(sentColors(sent)).toEqual([])

    await vi.waitFor(() => {
      expect(sentColors(sent)).toEqual([{ ground: "#101010" }])
    })
  })

  it("連続して色を変えても、送るのは最後の値の1回にまとまる", async () => {
    const sent: SentCommand[] = []
    renderScreenNav({}, (command) => {
      sent.push(command)
    })
    fireEvent.click(gear())
    const input = colorInput("領域の色")

    fireEvent.change(input, { target: { value: "#111111" } })
    fireEvent.change(input, { target: { value: "#222222" } })
    fireEvent.change(input, { target: { value: "#333333" } })

    await vi.waitFor(() => {
      expect(sentColors(sent)).toEqual([{ surface: "#333333" }])
    })
  })

  it("色を変えてすぐ閉じても、閉じた時点で覚えさせる", () => {
    vi.useFakeTimers()
    try {
      const sent: SentCommand[] = []
      renderScreenNav({}, (command) => {
        sent.push(command)
      })
      fireEvent.click(gear())

      fireEvent.change(colorInput("地の色"), { target: { value: "#101010" } })
      fireEvent.click(within(openedSettingsDialog()).getByRole("button", { name: "閉じる（Esc）" }))

      expect(sentColors(sent)).toEqual([{ ground: "#101010" }])
    } finally {
      vi.useRealTimers()
    }
  })

  // 色の検証は `changeAppearanceColor` の1箇所のまま（歯車へ移しても変えていない）。
  it("ground を ink と同じ色にしようとすると受け取らず、既定のまま", async () => {
    vi.useFakeTimers()
    try {
      const sent: SentCommand[] = []
      renderScreenNav({}, (command) => {
        sent.push(command)
      })
      fireEvent.click(gear())

      // 疑似 :root の --ink は #e8e3ea。同じ値にしようとする。
      fireEvent.change(colorInput("地の色"), { target: { value: "#e8e3ea" } })

      expect(readToken("--ground")).toBe("#191720")
      await vi.advanceTimersByTimeAsync(250)

      expect(sentColors(sent)).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it("開いただけでは覚えさせない", async () => {
    vi.useFakeTimers()
    try {
      const sent: SentCommand[] = []
      renderScreenNav({}, (command) => {
        sent.push(command)
      })
      fireEvent.click(gear())

      await vi.advanceTimersByTimeAsync(250)

      expect(sentColors(sent)).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  // 覚えた上書きを `documentElement` へ差すのは入口（`applyGearPreferences` の起動時の呼び出し）なので、
  // ここではその後の状態（= リロードして戻ってきた形）を作ってから開く。
  it("覚えた上書きが、開いたときの操作子の値に出る", () => {
    document.documentElement.style.setProperty("--ground", "#0a0a0a")

    renderScreenNav({
      gearPreferences: {
        ...BUILTIN_GEAR_PREFERENCES,
        appearanceColor: { ground: hexColorSchema.parse("#0a0a0a") },
      },
    })
    fireEvent.click(gear())

    expect(colorInput("地の色").value).toBe("#0a0a0a")
  })
})

// 新しいセッションの既定（docs/architecture/screen-design.md「設定の配置先」）。覚えるのはサーバなので、ここが見るのは
// 「届いた値をそのまま出す」「選ぶと `session.setSessionDefault` を送る」「全部許すは並べない」の3つ。
describe("設定の歯車（新しいセッションの既定）", () => {
  it("届いた既定をそのまま出す", () => {
    renderScreenNav({
      sessionDefault: {
        model: "sonnet",
        effort: "high",
        permissionMode: "plan",
        figurePreference: "chart",
      },
    })
    openFace("新しいセッション")

    expect(defaultSelect("モデル").value).toBe("sonnet")
    expect(defaultSelect("許可モード").value).toBe("plan")
  })

  it("許可モードの選択肢に「全部許す」は並ばない", () => {
    renderScreenNav()
    openFace("新しいセッション")

    expect([...defaultSelect("許可モード").options].map((option) => option.value)).toEqual([
      "default",
      "acceptEdits",
      "auto",
      "plan",
    ])
  })

  it.each([
    [
      "モデル",
      { model: "opus", effort: "high", permissionMode: "plan", figurePreference: "chart" },
      "sonnet",
      { model: "sonnet", effort: "high", permissionMode: "plan", figurePreference: "chart" },
    ],
    [
      "許可モード",
      { model: "haiku", effort: "medium", permissionMode: "auto", figurePreference: "chart" },
      "acceptEdits",
      {
        model: "haiku",
        effort: "medium",
        permissionMode: "acceptEdits",
        figurePreference: "chart",
      },
    ],
  ] as const)(
    "%s を選ぶと、ほかの欄はいまの値のまま session.setSessionDefault を送る",
    (label, sessionDefault, chosen, expected) => {
      const sent: unknown[] = []
      renderScreenNav({ sessionDefault }, (command) => sent.push(command))
      openFace("新しいセッション")

      fireEvent.change(defaultSelect(label), { target: { value: chosen } })

      expect(sent).toEqual([{ procedure: "session.setSessionDefault", ...expected }])
    },
  )
})

// effort の欄（帯の判定 `resolveEffortSelect` をそのまま再利用する。`docs/architecture/screen-design.md`
// 13.6）。帯のドロップダウンと同じ対応表（`modelEffortSupport`）から、既定のモデルの対応を
// 引くので、帯といま出しているモデルが違っても既定のモデルの対応がそのまま出る。
describe("設定の歯車（新しいセッションの既定の effort）", () => {
  const OPUS_SUPPORT = {
    model: "opus",
    resolvedModel: "claude-opus-5",
    supportsEffort: true,
    effortLevels: ["low", "medium", "high", "xhigh", "max"],
  } as const
  const HAIKU_SUPPORT = {
    model: "haiku",
    resolvedModel: "claude-haiku-4-5-20251001",
    supportsEffort: false,
    effortLevels: [],
  } as const
  const SONNET_SUPPORT = {
    model: "sonnet",
    resolvedModel: "claude-sonnet-5",
    supportsEffort: true,
    effortLevels: ["low", "medium", "high"],
  } as const

  // haiku は実測で supportsEffort が無いモデル（docs/history/decision.md）。帯といま出している
  // モデルが違っても、既定のモデル（haiku）の対応がそのまま出る。
  it("既定のモデルが対応しないと対応表が言っていれば選べない", () => {
    renderScreenNav({
      model: "claude-opus-5",
      sessionDefault: {
        model: "haiku",
        effort: "medium",
        permissionMode: "auto",
        figurePreference: "chart",
      },
      modelEffortSupport: [OPUS_SUPPORT, HAIKU_SUPPORT],
    })
    openFace("新しいセッション")

    expect(defaultSelect("effort（考える深さ）").disabled).toBe(true)
  })

  it("effort を選ぶと、いまのモデル・許可モードと一緒に session.setSessionDefault を送る", () => {
    const sent: unknown[] = []
    renderScreenNav(
      {
        sessionDefault: {
          model: "opus",
          effort: "medium",
          permissionMode: "plan",
          figurePreference: "chart",
        },
        modelEffortSupport: [OPUS_SUPPORT],
      },
      (command) => sent.push(command),
    )
    openFace("新しいセッション")

    fireEvent.change(defaultSelect("effort（考える深さ）"), { target: { value: "xhigh" } })

    expect(sent).toEqual([
      {
        procedure: "session.setSessionDefault",
        model: "opus",
        effort: "xhigh",
        permissionMode: "plan",
        figurePreference: "chart",
      },
    ])
  })

  it("返事を待たずに続けて変えると、2回目の送信に1回目の変更が乗る", () => {
    const sent: unknown[] = []
    renderScreenNav(
      {
        sessionDefault: {
          model: "opus",
          effort: "medium",
          permissionMode: "plan",
          figurePreference: "chart",
        },
        modelEffortSupport: [OPUS_SUPPORT],
      },
      (command) => sent.push(command),
    )
    openFace("新しいセッション")

    fireEvent.change(defaultSelect("モデル"), { target: { value: "sonnet" } })
    fireEvent.change(defaultSelect("effort（考える深さ）"), { target: { value: "low" } })

    expect(sent.at(-1)).toEqual({
      procedure: "session.setSessionDefault",
      model: "sonnet",
      effort: "low",
      permissionMode: "plan",
      figurePreference: "chart",
    })
  })

  it("送った値が届いたあとは、続けて届いたほかのタブの値に重ねて送る", () => {
    const sent: unknown[] = []
    renderScreenNav(
      {
        sessionDefault: {
          model: "opus",
          effort: "medium",
          permissionMode: "plan",
          figurePreference: "chart",
        },
        modelEffortSupport: [OPUS_SUPPORT, SONNET_SUPPORT],
      },
      (command) => sent.push(command),
    )
    openFace("新しいセッション")

    fireEvent.change(defaultSelect("モデル"), { target: { value: "sonnet" } })
    receiveSessionDefault({
      model: "sonnet",
      effort: "medium",
      permissionMode: "plan",
      figurePreference: "chart",
    })
    receiveSessionDefault({
      model: "sonnet",
      effort: "medium",
      permissionMode: "acceptEdits",
      figurePreference: "chart",
    })
    fireEvent.change(defaultSelect("effort（考える深さ）"), { target: { value: "low" } })

    expect(sent.at(-1)).toEqual({
      procedure: "session.setSessionDefault",
      model: "sonnet",
      effort: "low",
      permissionMode: "acceptEdits",
      figurePreference: "chart",
    })
  })
})

/** サーバが覚え直した既定を `session-default-changed` で届ける。 */
function receiveSessionDefault(sessionDefault: SessionDefault): void {
  act(() => {
    useSession.getState().receive({
      type: "events",
      events: [{ at: 0, event: { kind: "session-default-changed", sessionDefault } }],
    })
  })
}

/** 開いている面の、名前が label の行の `<select>`。 */
function defaultSelect(label: string): HTMLSelectElement {
  return controlOf(label, HTMLSelectElement, `行「${label}」の <select>`)
}

// 書き上げる演出の速さ（docs/architecture/screen-design.md「設定の配置先」）。覚えるのはサーバで、表示は届いた値に従う。
describe("設定の歯車（書き上げる演出の速さ）", () => {
  it("選ぶとすぐ session.setGearPreference を送る（色と違いまとめない）", () => {
    const sent: SentCommand[] = []
    renderScreenNav({}, (command) => {
      sent.push(command)
    })
    openFace("演出")

    fireEvent.click(revealSpeedChoice("速い"))

    expect(sent).toEqual([
      { procedure: "session.setGearPreference", field: "revealSpeed", value: "fast" },
    ])
  })

  it("届いた選択が、開いたときの操作子の値に出る", () => {
    renderScreenNav({ gearPreferences: { ...BUILTIN_GEAR_PREFERENCES, revealSpeed: "fast" } })
    openFace("演出")

    expect(revealSpeedChoice("速い").getAttribute("aria-checked")).toBe("true")
  })
})

function revealSpeedChoice(label: string): HTMLElement {
  return within(
    within(openedSettingsDialog()).getByRole("radiogroup", { name: "書き上げる演出の速さ" }),
  ).getByRole("radio", { name: label })
}
