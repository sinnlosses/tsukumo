import { describe, expect, it } from "vitest"

import {
  isBeforeAfterPair,
  isBeforeOf,
  isDivisionPair,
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

describe("区分の名前の判定", () => {
  it.each([
    ["午前", "午後"],
    ["前半", "後半"],
    ["前期", "後期"],
    ["前編", "後編"],
    ["1月の午前", "1月の午後"],
  ])("%s と %s は順番に関わらず区分の名前", (earlier, later) => {
    expect([isDivisionPair(earlier, later), isDivisionPair(later, earlier)]).toEqual([true, true])
  })

  it.each([
    ["変更前", "変更後"],
    ["直前", "直後"],
    ["午前の変更前", "午前の変更後"],
    ["導入前期間", "導入後期間"],
    ["導入前半年", "導入後半年"],
  ])("%s と %s は区分の名前でない", (left, right) => {
    expect(isDivisionPair(left, right)).toBe(false)
  })
})
