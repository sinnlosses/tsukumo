import { describe, expect, it } from "vitest"

import {
  gearPreferenceChangeSchema,
  HUB_LIST_WIDTH_RANGE,
} from "../../../src/shared/session/gear-preference.ts"

describe("gearPreferenceChangeSchema", () => {
  it("セッションのサイドバーの幅は範囲の外を上下どちらの側でも書き込みで受け取らない", () => {
    const accepts = (value: number) =>
      gearPreferenceChangeSchema.safeParse({ field: "hubListWidth", value }).success
    expect(accepts(HUB_LIST_WIDTH_RANGE.min - 1)).toBe(false)
    expect(accepts(HUB_LIST_WIDTH_RANGE.min)).toBe(true)
    expect(accepts(HUB_LIST_WIDTH_RANGE.max)).toBe(true)
    expect(accepts(HUB_LIST_WIDTH_RANGE.max + 1)).toBe(false)
  })
})
