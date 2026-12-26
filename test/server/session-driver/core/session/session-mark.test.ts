import { describe, expect, it } from "vitest"

import {
  readSessionMark,
  sessionTag,
} from "../../../../../src/server/session-driver/core/session/session-mark.ts"
import { checkedSessionSlot } from "../../../../fixture/session-slot.ts"

const FIRST = checkedSessionSlot(1)
const SECOND = checkedSessionSlot(2)

describe("sessionTag", () => {
  it("キャラクターパックごとに違う印を組み立てる（キャラクターごとに別のセッション）", () => {
    expect(sessionTag("tsukumo", false, FIRST)).toBe("tsukumo:tsukumo@1")
    expect(sessionTag("tsukumo-spirit", false, FIRST)).toBe("tsukumo:tsukumo-spirit@1")
  })

  it("雑談と仕事でも違う印になる（同じパックでも別のセッション）", () => {
    expect(sessionTag("tsukumo", true, FIRST)).toBe("tsukumo:tsukumo:chat@1")
    expect(sessionTag("tsukumo-spirit", true, FIRST)).toBe("tsukumo:tsukumo-spirit:chat@1")
  })

  it("目印はレジストリの番号そのもの", () => {
    expect(sessionTag("tsukumo", false, SECOND)).toBe("tsukumo:tsukumo@2")
    expect(sessionTag("tsukumo", true, checkedSessionSlot(13))).toBe("tsukumo:tsukumo:chat@13")
  })
})

describe("readSessionMark", () => {
  it("組み立てた印を読み戻すと、目印（番号）と印がそのまま取れる", () => {
    expect(readSessionMark(sessionTag("架空のパック", false, FIRST))).toEqual({
      markNumber: 1,
      tag: "tsukumo:架空のパック@1",
      family: "tsukumo:架空のパック",
    })
    expect(readSessionMark(sessionTag("架空のパック", true, SECOND))).toEqual({
      markNumber: 2,
      tag: "tsukumo:架空のパック:chat@2",
      family: "tsukumo:架空のパック:chat",
    })
  })

  it("目印がポートだった頃の印も、そのまま読める（互換）", () => {
    expect(readSessionMark("tsukumo:架空のパック@7328")).toEqual({
      markNumber: 7328,
      tag: "tsukumo:架空のパック@7328",
      family: "tsukumo:架空のパック",
    })
  })

  it("目印の無い昔の印は 1 とみなし、今の形に揃える（互換）", () => {
    expect(readSessionMark("tsukumo:架空のパック")).toEqual({
      markNumber: 1,
      tag: sessionTag("架空のパック", false, FIRST),
      family: "tsukumo:架空のパック",
    })
    expect(readSessionMark("tsukumo:架空のパック:chat")).toEqual({
      markNumber: 1,
      tag: sessionTag("架空のパック", true, FIRST),
      family: "tsukumo:架空のパック:chat",
    })
  })

  it("1文字の尻尾は目印として読まない", () => {
    expect(readSessionMark("tsukumo:架空のパック@A")).toEqual({
      markNumber: 1,
      tag: "tsukumo:架空のパック@A@1",
      family: "tsukumo:架空のパック@A",
    })
  })

  it("tsukumo の印でないものは読まない（素の claude のセッション）", () => {
    expect(readSessionMark("")).toBeUndefined()
    expect(readSessionMark("tsukumo")).toBeUndefined()
    expect(readSessionMark("べつの道具:架空のパック@1")).toBeUndefined()
  })

  it("名前に @ を含むパックも、組み立てた印と同じ形に揃う", () => {
    const tag = sessionTag("架空@パック", false, FIRST)
    const mark = { markNumber: 1, tag, family: "tsukumo:架空@パック" }
    expect(readSessionMark("tsukumo:架空@パック")).toEqual(mark)
    expect(readSessionMark(tag)).toEqual(mark)
  })

  it("番号としてもポートとしても読めない目印は、目印が無いものとして扱う", () => {
    expect(readSessionMark("tsukumo:架空のパック@65536")).toEqual({
      markNumber: 1,
      tag: "tsukumo:架空のパック@65536@1",
      family: "tsukumo:架空のパック@65536",
    })
  })
})
