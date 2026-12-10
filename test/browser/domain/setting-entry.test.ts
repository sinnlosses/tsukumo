import { describe, expect, it } from "vitest"

import { displayWidth } from "../../../src/browser/components/frame/screen-nav/domain/display-width.ts"
import { SETTING_ENTRIES } from "../../../src/browser/domain/setting-entry.ts"

const DESCRIPTION_MAX_WIDTH = 36

describe("SETTING_ENTRIES の説明", () => {
  it(`どの行も表示幅（全角1・半角0.5）が ${String(DESCRIPTION_MAX_WIDTH)} 以下`, () => {
    expect(
      SETTING_ENTRIES.filter(
        (entry) => displayWidth(entry.description) > DESCRIPTION_MAX_WIDTH,
      ).map((entry) => entry.itemKey),
    ).toEqual([])
  })

  it("裏方のモデルの行は、群の注と重なる「モデル」で終わらない", () => {
    expect(
      SETTING_ENTRIES.filter((entry) => "group" in entry && entry.group === "background-model")
        .filter((entry) => entry.description.endsWith("モデル"))
        .map((entry) => entry.itemKey),
    ).toEqual([])
  })
})
