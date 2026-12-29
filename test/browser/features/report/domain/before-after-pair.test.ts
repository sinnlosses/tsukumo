import { describe, expect, it } from "vitest"

import {
  isBeforeAfterPair,
  isBeforeOf,
} from "../../../../../src/browser/features/report/domain/before-after-pair.ts"

describe("前後の対の判定", () => {
  it.each([
    ["変更前", "変更後"],
    ["前", "後"],
    ["Before", "After"],
  ])("%s と %s は順番に関わらず対で、前の側は先の名前だけ", (before, after) => {
    expect([isBeforeAfterPair(before, after), isBeforeAfterPair(after, before)]).toEqual([
      true,
      true,
    ])
    expect([isBeforeOf(before, after), isBeforeOf(after, before)]).toEqual([true, false])
  })

  it.each([
    ["スマホ", "PC"],
    ["変更前", "変更前"],
    ["変更前", "改善後"],
  ])("%s と %s は対でない", (left, right) => {
    expect(isBeforeAfterPair(left, right)).toBe(false)
  })
})
