import { describe, expect, it } from "vitest"

import { faceRingOf } from "../../../../../../src/browser/components/frame/session-sidebar/domain/face-ring.ts"

const TONE = "var(--room-tone)"
const REST = "var(--rule-soft)"

describe("faceRingOf", () => {
  it("作業中は区間の数で割り、済み・いま・これからを塗り分ける", () => {
    expect(faceRingOf("working", ["done", "current", "upcoming"])).toBe(
      `conic-gradient(${[
        `transparent 0deg 7deg, ${TONE} 7deg 120deg`,
        `transparent 120deg 127deg, color-mix(in srgb, ${TONE} 55%, ${REST}) 127deg 240deg`,
        `transparent 240deg 247deg, ${REST} 247deg 360deg`,
      ].join(", ")})`,
    )
  })

  it("止まった行は、いまの区間も状態の色で塗る", () => {
    expect(faceRingOf("awaiting-answer", ["asking", "upcoming"])).toContain(`${TONE} 7deg 180deg`)
    expect(faceRingOf("failed", ["current", "upcoming"])).toContain(`${TONE} 7deg 180deg`)
  })

  it("区間が1つ以下か完了なら1色の輪、待機中は目立たない1色の輪にする", () => {
    expect(faceRingOf("working", ["current"])).toBe(TONE)
    expect(faceRingOf("awaiting-answer", [])).toBe(TONE)
    expect(faceRingOf("done", ["done", "done"])).toBe(TONE)
    expect(faceRingOf("done-quiet", ["done", "done"])).toBe(TONE)
    expect(faceRingOf("idle", ["done", "current"])).toBe(REST)
  })
})
