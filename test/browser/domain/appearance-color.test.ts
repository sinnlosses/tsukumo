import { readFileSync } from "node:fs"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  APPEARANCE_THEMES,
  changeAppearanceColor,
  matchingThemeId,
  themeOverride,
} from "../../../src/browser/domain/appearance-color.ts"
import {
  applyAppearanceColorOverride,
  readCurrentColor,
} from "../../../src/browser/stores/appearance-color-root.ts"
import {
  MAX_BACKGROUND_VEIL,
  MIN_BACKGROUND_VEIL,
} from "../../../src/shared/character-pack/character-background.ts"
import {
  DEFAULT_APPEARANCE_COLOR_OVERRIDE,
  foldGearPreferences,
  hexColorSchema,
  type AppearanceColorOverride,
  type HexColor,
} from "../../../src/shared/session/gear-preference.ts"

const MIN_CONTRAST = 4.5

function hex(value: string): HexColor {
  return hexColorSchema.parse(value)
}

function foldColor(raw: unknown): AppearanceColorOverride {
  return foldGearPreferences({ appearanceColor: raw }).values.appearanceColor
}

/**
 * 覆いの下に1色の画像があるときの地と、字のコントラスト比（テスト側で独立に計算する。
 * 実装と同じ式を書き写すのではなく、WCAG の定義そのままを短く書く）。
 */
function contrastOfVeiled(ground: string, image: string, veil: number, ink: string): number {
  const mixed = [1, 3, 5].map(
    (at) =>
      Number.parseInt(ground.slice(at, at + 2), 16) * veil +
      Number.parseInt(image.slice(at, at + 2), 16) * (1 - veil),
  )
  const luminance = (channels: readonly number[]): number =>
    [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
      const channel = (channels[index] ?? 0) / 255
      return (
        sum + weight * (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      )
    }, 0)
  const inkChannels = [1, 3, 5].map((at) => Number.parseInt(ink.slice(at, at + 2), 16))
  const [lighter, darker] = [luminance(mixed), luminance(inkChannels)].toSorted((a, b) => b - a)
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05)
}

// 本物の theme.css は読み込まないので、「上書きが無いときの既定値」だけを疑似 :root として
// 用意する（`<style>` 要素。カスケードの優先度は inline style より低いので、
// `removeProperty` で上書きを外したときに正しくここへ戻る。inline style で直接シミュレート
// すると「既定」と「上書き」の区別が付けられない）。
let themeStyleElement: HTMLStyleElement | undefined

beforeEach(() => {
  document.documentElement.style.removeProperty("--ground")
  document.documentElement.style.removeProperty("--surface")
  document.documentElement.style.removeProperty("--ink")
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent = ":root { --ground: #191720; --surface: #221f2b; --ink: #e8e3ea; }"
  document.head.appendChild(themeStyleElement)
})

afterEach(() => {
  document.documentElement.style.removeProperty("--ground")
  document.documentElement.style.removeProperty("--surface")
  document.documentElement.style.removeProperty("--ink")
  themeStyleElement?.remove()
  themeStyleElement = undefined
})

describe("覚えた色の読み戻し", () => {
  it("覚えた値が無ければ既定（上書き無し）を返す", () => {
    expect(foldColor(undefined)).toEqual(DEFAULT_APPEARANCE_COLOR_OVERRIDE)
  })

  it("覚えた値をそのまま読み戻す", () => {
    const saved: AppearanceColorOverride = {
      ground: hex("#000000"),
      surface: undefined,
      ink: hex("#ffffff"),
    }
    expect(foldColor(saved)).toEqual(saved)
  })

  it("16進として不正な値は既定（undefined）へ落ちる", () => {
    expect(foldColor({ ground: "red", surface: 1, ink: "#zzzzzz" })).toEqual(
      DEFAULT_APPEARANCE_COLOR_OVERRIDE,
    )
  })
})

describe("applyAppearanceColorOverride", () => {
  it("documentElement の CSS カスタムプロパティに反映する", () => {
    applyAppearanceColorOverride({
      ground: hex("#123456"),
      surface: hex("#654321"),
      ink: undefined,
    })
    expect(readCurrentColor("ground")).toBe("#123456")
    expect(readCurrentColor("surface")).toBe("#654321")
    // ink は上書き無し（undefined）。既定に落ちて --ink の値（このテストでは疑似 :root）が残る。
    expect(readCurrentColor("ink")).toBe("#e8e3ea")
  })
})

describe("applyAppearanceColorOverride が差す背景の覆いの下限", () => {
  it("既定の3色では下限（0.7）のまま引き上げず、documentElement に差す（背景を敷く CSS が読む）", () => {
    expect(appliedVeilFloor(DEFAULT_APPEARANCE_COLOR_OVERRIDE)).toBe(MIN_BACKGROUND_VEIL)
  })

  it("地と字が下限ぎりぎりの組では、覆いを不透明まで引き上げる（行き止まらない）", () => {
    // #767676 と #ffffff の比はちょうど 4.5 前後。覆いを薄くするとどちらの端でも割るので、
    // 上限まで上がる。
    expect(
      appliedVeilFloor({ ground: hex("#767676"), surface: undefined, ink: hex("#ffffff") }),
    ).toBe(MAX_BACKGROUND_VEIL)
  })

  it("引き上げた覆いは、画像が真っ白でも真っ黒でも 4.5 を満たす", () => {
    const ground = hex("#3a3a3a")
    const ink = hex("#ffffff")
    const veil = appliedVeilFloor({ ground, surface: undefined, ink })

    expect(veil).toBeGreaterThanOrEqual(MIN_BACKGROUND_VEIL)
    for (const image of ["#ffffff", "#000000"]) {
      expect(contrastOfVeiled(ground, image, veil, ink)).toBeGreaterThanOrEqual(MIN_CONTRAST)
    }
  })
})

function appliedVeilFloor(override: AppearanceColorOverride): number {
  applyAppearanceColorOverride(override)
  return Number(
    getComputedStyle(document.documentElement)
      .getPropertyValue("--character-background-veil-floor")
      .trim(),
  )
}

function themeCssInkBright(): string {
  const css = readFileSync("src/browser/styles/theme.css", "utf8")
  const value = /--ink-bright: (#[0-9a-f]{6});/u.exec(css)?.[1]
  if (value === undefined) {
    throw new Error("theme.css に --ink-bright の16進6桁が無い")
  }
  return value
}

describe("changeAppearanceColor", () => {
  const INK_BRIGHT = themeCssInkBright()
  const SHOWN = { ground: "#191720", ink: "#e8e3ea", inkBright: INK_BRIGHT }

  it("読める組み合わせはそのまま受け取る", () => {
    const next = changeAppearanceColor(
      DEFAULT_APPEARANCE_COLOR_OVERRIDE,
      "ground",
      "#000000",
      SHOWN,
    )
    expect(next).toEqual({
      kind: "accepted",
      override: { ground: "#000000", surface: undefined, ink: undefined },
    })
  })

  it("surface は字との組の検査の対象外で、字との差が足りなくても受け取る", () => {
    const next = changeAppearanceColor(
      DEFAULT_APPEARANCE_COLOR_OVERRIDE,
      "surface",
      "#777777",
      SHOWN,
    )
    expect(next).toEqual({
      kind: "accepted",
      override: { ground: undefined, surface: "#777777", ink: undefined },
    })
  })

  it.each([
    ["ground", "#ffffff", SHOWN],
    ["ground", "#ffffff", { ...SHOWN, ink: "#000000" }],
    ["surface", "#f2f2f5", SHOWN],
  ] as const)(
    "%s を %s にしようとすると、字の色にかかわらず固定の明るい字が読めないことを理由に受け取らない",
    (key, value, shown) => {
      expect(changeAppearanceColor(DEFAULT_APPEARANCE_COLOR_OVERRIDE, key, value, shown)).toEqual({
        kind: "ink-bright-low-contrast",
        key,
      })
    },
  )

  it.each(APPEARANCE_THEMES.map((theme) => [theme.name, theme] as const))(
    "%s の地と領域は固定の明るい字の検査を通る",
    (_name, theme) => {
      const shown = { ...SHOWN, ink: theme.ink }
      for (const key of ["ground", "surface"] as const) {
        expect(
          changeAppearanceColor(DEFAULT_APPEARANCE_COLOR_OVERRIDE, key, theme[key], shown).kind,
        ).toBe("accepted")
      }
    },
  )

  it("16進として不正な値は受け取らない", () => {
    const current: AppearanceColorOverride = {
      ground: hex("#000000"),
      surface: undefined,
      ink: undefined,
    }
    expect(changeAppearanceColor(current, "ground", "not-a-color", SHOWN)).toEqual({
      kind: "invalid-color",
    })
  })

  it.each(["#fff", "rgb(0, 0, 0)", ""])(
    "相手側の今の色が %j のように16進6桁でなければ、通さず受け取らない",
    (token) => {
      const current = DEFAULT_APPEARANCE_COLOR_OVERRIDE
      expect(changeAppearanceColor(current, "ground", "#000000", { ...SHOWN, ink: token })).toEqual(
        { kind: "invalid-color" },
      )
      expect(changeAppearanceColor(current, "ink", "#ffffff", { ...SHOWN, ground: token })).toEqual(
        { kind: "invalid-color" },
      )
      expect(
        changeAppearanceColor(current, "surface", "#000000", { ...SHOWN, inkBright: token }),
      ).toEqual({ kind: "invalid-color" })
    },
  )

  it.each([
    ["ground", "#2a2a35", { ...SHOWN, ink: "#2a2a35" }],
    ["ink", "#191720", SHOWN],
    ["ink", "#101820", { ...SHOWN, ground: "#101820" }],
  ] as const)(
    "%s を相手と同じ色にしようとすると（%s）、差が足りないことを理由に受け取らない",
    (key, value, shown) => {
      expect(changeAppearanceColor(DEFAULT_APPEARANCE_COLOR_OVERRIDE, key, value, shown)).toEqual({
        kind: "low-contrast",
        key,
      })
    },
  )

  it("読めるところまで離れた色は受け取る", () => {
    const next = changeAppearanceColor(DEFAULT_APPEARANCE_COLOR_OVERRIDE, "ink", "#f5f5f5", SHOWN)
    expect(next).toEqual({
      kind: "accepted",
      override: { ground: undefined, surface: undefined, ink: "#f5f5f5" },
    })
  })
})

describe("テーマの組", () => {
  it.each(APPEARANCE_THEMES.map((theme) => [theme.name, theme] as const))(
    "%s は地と字の差が下限を満たす",
    (_name, theme) => {
      expect(contrastOfVeiled(theme.ground, "#000000", 1, theme.ink)).toBeGreaterThanOrEqual(
        MIN_CONTRAST,
      )
    },
  )

  it("夜は theme.css の既定と同じ値で、選ぶと上書きを外す", () => {
    const css = readFileSync("src/browser/styles/theme.css", "utf8")
    const night = APPEARANCE_THEMES[0]
    expect(css).toContain(`--ground: ${night.ground};`)
    expect(css).toContain(`--surface: ${night.surface};`)
    expect(css).toContain(`--ink: ${night.ink};`)
    expect(themeOverride(night)).toEqual(DEFAULT_APPEARANCE_COLOR_OVERRIDE)
  })

  it("見えている3色が組と同じならそのテーマ、違えばカスタム", () => {
    const dusk = APPEARANCE_THEMES[2]
    expect(matchingThemeId({ ground: "#141A26", surface: dusk.surface, ink: dusk.ink })).toBe(
      "dusk",
    )
    expect(matchingThemeId({ ground: "#000000", surface: dusk.surface, ink: dusk.ink })).toBe(
      "custom",
    )
  })
})
