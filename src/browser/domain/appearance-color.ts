// 使う人が変えられる3色（`ground` / `surface` / `ink`）の検査と、`:root` へ差す内容の判断。
// 既定値は `theme.css` の `:root` にしかないので、「上書きしない」を `undefined` で表し、JS 側に既定の16進を持たない。
// 上書きが無いときの実際の色は、`:root` のトークンを読む側（`appearance-color-root`）が計算済みスタイルから読む。
//
// `<input type="color">` が渡す値の型を確定させるのはここだけ。

import {
  MAX_BACKGROUND_VEIL,
  MIN_BACKGROUND_VEIL,
} from "../../shared/character-pack/character-background.ts"
import {
  APPEARANCE_COLOR_TOKEN_NAME,
  hexColorSchema,
  type AppearanceColorOverride,
  type HexColor,
} from "../../shared/session/gear-preference.ts"
import { relativeLuminance } from "../utils/relative-luminance.ts"

export type AppearanceColorKey = "ground" | "surface" | "ink"

// `ground` と `ink` の組が本文を読める下限。WCAG 2.1 SC 1.4.3（AA、通常テキスト）と同じ 4.5:1 を採る。
const MIN_CONTRAST = 4.5

// 固定の `--ink-bright`（見出しなど）が `ground`・`surface` の上で読める下限。WCAG 2.1 SC 1.4.3 の大きい字と同じ 3:1 を採る。
const MIN_INK_BRIGHT_CONTRAST = 3

const TOKEN_NAME = APPEARANCE_COLOR_TOKEN_NAME
export const APPEARANCE_COLOR_KEYS = [
  "ground",
  "surface",
  "ink",
] as const satisfies readonly AppearanceColorKey[]
/**
 * 背景の覆いの不透明度の下限を渡す先。
 * 読むのは `conversation-layout.module.css` の `.layout-ground` 1箇所で、パックが書いた `veil` とこの下限の大きいほうが効く。
 */
const BACKGROUND_VEIL_FLOOR_TOKEN_NAME = "--character-background-veil-floor"

export type AppearanceTheme = {
  readonly id: "night" | "ink" | "dusk" | "lantern"
  readonly name: string
  readonly ground: HexColor
  readonly surface: HexColor
  readonly ink: HexColor
}

/**
 * 設定の「見た目」に並べるテーマの組。差し色はキャラクターのパックの持ち物なので入れない。
 * `night` は `theme.css` の `:root` の既定と同じ値で、選ぶと上書きを外す（既定の色が変わっても追随する）。
 * 見本の札を描くために16進を持つ。
 */
export const APPEARANCE_THEMES = [
  {
    id: "night",
    name: "夜",
    ground: hexColorSchema.parse("#191720"),
    surface: hexColorSchema.parse("#221f2b"),
    ink: hexColorSchema.parse("#e8e3ea"),
  },
  {
    id: "ink",
    name: "墨",
    ground: hexColorSchema.parse("#101012"),
    surface: hexColorSchema.parse("#1b1b1f"),
    ink: hexColorSchema.parse("#d9d9de"),
  },
  {
    id: "dusk",
    name: "宵",
    ground: hexColorSchema.parse("#141a26"),
    surface: hexColorSchema.parse("#1d2534"),
    ink: hexColorSchema.parse("#e2e8f2"),
  },
  {
    id: "lantern",
    name: "行灯",
    ground: hexColorSchema.parse("#1d1915"),
    surface: hexColorSchema.parse("#2a241e"),
    ink: hexColorSchema.parse("#efe6da"),
  },
] as const satisfies readonly AppearanceTheme[]

/** テーマを選んだときの上書き。`night` は既定なので上書きしない。 */
export function themeOverride(theme: AppearanceTheme): AppearanceColorOverride {
  return theme.id === "night"
    ? { ground: undefined, surface: undefined, ink: undefined }
    : { ground: theme.ground, surface: theme.surface, ink: theme.ink }
}

/** いま見えている3色と同じ組のテーマの id。どの組とも違えば `custom`。 */
export function matchingThemeId(
  shown: Record<AppearanceColorKey, string>,
): AppearanceTheme["id"] | "custom" {
  const found = APPEARANCE_THEMES.find(
    (theme) =>
      theme.ground === shown.ground.toLowerCase() &&
      theme.surface === shown.surface.toLowerCase() &&
      theme.ink === shown.ink.toLowerCase(),
  )
  return found === undefined ? "custom" : found.id
}

/** `:root` に差す1つのトークン。`value` が `undefined` なら差さずに外す（既定に戻す）。 */
export type RootTokenWrite = {
  readonly name: string
  readonly value?: string
}

/** 3色を `:root` のトークンへ差す内容。`undefined` は「上書きしない」＝ 既定に戻す。 */
export function appearanceTokenWrites(value: AppearanceColorOverride): readonly RootTokenWrite[] {
  return APPEARANCE_COLOR_KEYS.map((key) => ({ name: TOKEN_NAME[key], value: value[key] }))
}

/**
 * 背景の覆いの下限を `:root` に差す内容。`shown` は3色を差したあとの、いま見えている `ground` と `ink`。
 * 下限はいまの `ground` と `ink` から決まるので、色を変えるたびに計算し直さないと、字を変えたあとに背景の上の本文が読めなくなる。
 */
export function backgroundVeilFloorWrite(shown: ShownColors): RootTokenWrite {
  const ground = parseHexColor(shown.ground)
  const ink = parseHexColor(shown.ink)
  return {
    name: BACKGROUND_VEIL_FLOOR_TOKEN_NAME,
    value:
      ground === undefined || ink === undefined
        ? undefined
        : String(backgroundVeilFloor(ground, ink)),
  }
}

/** 今その色に見えている16進値を読むトークンの名前。 */
export function appearanceTokenName(key: AppearanceColorKey): string {
  return TOKEN_NAME[key]
}

/** 今のキャラクターの色のトークン。差し色が定義に無いパックの `<input type="color">` の初期値に使う。 */
export const ACCENT_TOKEN_NAME = "--accent"

/** 見出しなどの、使う人が変えられない明るい字の色のトークン。 */
export const INK_BRIGHT_TOKEN_NAME = "--ink-bright"

/**
 * 1色を変えようとした結果。受け取らなかったときは理由を持つので、画面は黙って元の色に戻すのではなく、なぜ効かなかったかを出せる。
 * どちらの理由も `key` は変えようとした側。
 */
export type AppearanceColorChange =
  | { readonly kind: "accepted"; readonly override: AppearanceColorOverride }
  | { readonly kind: "invalid-color" }
  | { readonly kind: "low-contrast"; readonly key: "ground" | "ink" }
  | { readonly kind: "ink-bright-low-contrast"; readonly key: "ground" | "surface" }

/** 変えようとした色の相手側として比べる、今その色に見えている `ground`・`ink`・`--ink-bright`。 */
export type ShownColors = {
  readonly ground: string
  readonly ink: string
  readonly inkBright: string
}

/**
 * 使う人が1色を変えようとしたときの境界。
 * `ground` / `surface` は先に固定の `--ink-bright` と比べる。
 * 動かせない相手との差を先に出さないと、`ink` を変えれば通るように読めてしまう。
 * 次に `ground` / `ink` を組で検証する。どちらかで下回ったらその1色を受け取らない。
 *
 * 受け取らないだけで、それまでの上書きは消さない。
 * 消すと「地を決めたあとに字で読めない色を試したら、地の設定まで失われる」ことになる。
 * `current` は設定時に検証を通っているので、そのまま残しても読める組であることは保たれる。
 */
export function changeAppearanceColor(
  current: AppearanceColorOverride,
  key: AppearanceColorKey,
  value: string,
  shown: ShownColors,
): AppearanceColorChange {
  const color = parseHexColor(value)
  if (color === undefined) {
    return { kind: "invalid-color" }
  }
  if (key !== "ink") {
    const inkBright = parseHexColor(shown.inkBright)
    if (inkBright === undefined) {
      return { kind: "invalid-color" }
    }
    if (contrastRatio(color, inkBright) < MIN_INK_BRIGHT_CONTRAST) {
      return { kind: "ink-bright-low-contrast", key }
    }
  }
  if (key === "surface") {
    return { kind: "accepted", override: { ...current, surface: color } }
  }

  const ground = key === "ground" ? color : parseHexColor(shown.ground)
  const ink = key === "ink" ? color : parseHexColor(shown.ink)
  if (ground === undefined || ink === undefined) {
    return { kind: "invalid-color" }
  }
  if (contrastRatio(ground, ink) < MIN_CONTRAST) {
    return { kind: "low-contrast", key }
  }
  return { kind: "accepted", override: { ...current, [key]: color } }
}

/**
 * 背景の覆いの不透明度の下限。画像の中身を1ピクセルも読まずに決める。
 * 覆いの下の色は必ず `ground` と画像の色を結ぶ線分の上に来るので、線分の端（真っ白・真っ黒）で {@link MIN_CONTRAST} を満たせば、どんな画像でも満たす。
 *
 * 定義の側の下限（`MIN_BACKGROUND_VEIL`）から 0.01 ずつ上げ、両端とも満たす最初の値を返す。
 * `ground` と `ink` の組は境界が 4.5 以上に保っているので、覆いが不透明になる端（`MAX_BACKGROUND_VEIL`）まで上げれば必ず満たせる（引き上げが行き止まらない）。
 */
function backgroundVeilFloor(ground: HexColor, ink: HexColor): number {
  const inkLuminance = hexLuminance(ink)
  for (let step = MIN_BACKGROUND_VEIL * VEIL_STEPS; step < VEIL_STEPS; step += 1) {
    const veil = step / VEIL_STEPS
    const readable = WORST_IMAGE_CHANNELS.every(
      (channel) =>
        contrastOfLuminance(veiledLuminance(ground, channel, veil), inkLuminance) >= MIN_CONTRAST,
    )
    if (readable) {
      return veil
    }
  }
  return MAX_BACKGROUND_VEIL
}

function parseHexColor(value: unknown): HexColor | undefined {
  const parsed = hexColorSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

/** WCAG 2.1 のコントラスト比（1〜21）。 */
function contrastRatio(hexA: HexColor, hexB: HexColor): number {
  return contrastOfLuminance(hexLuminance(hexA), hexLuminance(hexB))
}

function contrastOfLuminance(luminanceA: number, luminanceB: number): number {
  const lighter = Math.max(luminanceA, luminanceB)
  const darker = Math.min(luminanceA, luminanceB)
  return (lighter + 0.05) / (darker + 0.05)
}

function hexLuminance(hex: HexColor): number {
  return relativeLuminance(
    channelByte(hex, RED_AT) / 255,
    channelByte(hex, GREEN_AT) / 255,
    channelByte(hex, BLUE_AT) / 255,
  )
}

/**
 * 覆い（`ground` 一色を `veil` の不透明度にしたもの）の下に、全チャンネルが `channel` の画像が
 * あるときの地の相対輝度。合成は sRGB のまま（ブラウザの重ね合わせと同じ）。
 */
function veiledLuminance(ground: HexColor, channel: number, veil: number): number {
  const mixed = (at: number): number => channelByte(ground, at) * veil + channel * (1 - veil)
  return relativeLuminance(mixed(RED_AT) / 255, mixed(GREEN_AT) / 255, mixed(BLUE_AT) / 255)
}

function channelByte(hex: HexColor, start: number): number {
  return Number.parseInt(hex.slice(start, start + 2), 16)
}

const [RED_AT, GREEN_AT, BLUE_AT] = [1, 3, 5]

/** 覆いの下でいちばん危ない画像の色（真っ白と真っ黒）を、チャンネル値で持つ（16進を書いてよいのは `theme.css` だけ）。 */
const WORST_IMAGE_CHANNELS = [0, 255] as const

const VEIL_STEPS = 100
