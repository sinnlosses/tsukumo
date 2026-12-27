// 画面の色を `document.documentElement`（`:root`）のトークンへ差す・そこから読む。色の検査と差す内容の判断は `appearance-color`。

import {
  APPEARANCE_COLOR_TOKEN_NAME,
  type AppearanceColorOverride,
} from "../../shared/session/gear-preference.ts"
import {
  ACCENT_TOKEN_NAME,
  appearanceTokenWrites,
  backgroundVeilFloorWrite,
  INK_BRIGHT_TOKEN_NAME,
  type AppearanceColorKey,
  type RootTokenWrite,
  type ShownColors,
} from "../domain/appearance-color.ts"

/** `:root` に反映する。`undefined` は「上書きしない」＝ 既定に戻す。背景の覆いの下限も差し直す。 */
export function applyAppearanceColorOverride(value: AppearanceColorOverride): void {
  appearanceTokenWrites(value).forEach(writeRootToken)
  writeRootToken(backgroundVeilFloorWrite(readShownColors()))
}

/** 今その色に見えている16進値。上書き中ならその値、無ければ `:root` の既定値。 */
export function readCurrentColor(key: AppearanceColorKey): string {
  return readRootToken(APPEARANCE_COLOR_TOKEN_NAME[key])
}

/** 色を変えるときの検査の相手として、いま見えている色を読む。 */
export function readShownColors(): ShownColors {
  return {
    ground: readCurrentColor("ground"),
    ink: readCurrentColor("ink"),
    inkBright: readRootToken(INK_BRIGHT_TOKEN_NAME),
  }
}

/** 今のキャラクターの色（`--accent`）。パックが差した値、無ければ `theme.css` の `:root` の既定値が返る。 */
export function readAccentColor(): string {
  return readRootToken(ACCENT_TOKEN_NAME)
}

/** トークン1つを `:root` へ差す。`value` が無ければ外して既定に戻す。 */
export function writeRootToken(write: RootTokenWrite): void {
  if (write.value === undefined) {
    document.documentElement.style.removeProperty(write.name)
  } else {
    document.documentElement.style.setProperty(write.name, write.value)
  }
}

function readRootToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
