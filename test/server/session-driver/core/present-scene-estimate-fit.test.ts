import { describe, expect, it } from "vitest"

import {
  deliverPresentScene,
  EMPTY_PRESENT_SCENE_MEMORY,
  presentSceneKinds,
  presentSceneNote,
} from "../../../../src/server/session-driver/core/present-scene-delivery.ts"
import type { EstimateFit } from "../../../../src/server/session-driver/core/present-scene-estimate-fit.ts"
import type { PresentScene } from "../../../../src/server/session-driver/core/present-scene.ts"

// 値はすべて架空。

function sceneWith(estimateFit: EstimateFit): PresentScene {
  return { timeBand: "daytime", estimateFit }
}

const DELEGATED = { count: 12, ratio: 1.4, inRange: 5 }
const SOLO = { count: 30, ratio: 0.8, inRange: 21 }

describe("見積もりの当たり（deliverPresentScene）", () => {
  it("群が初めて下限を越えたときと丸めた倍率が変わったときだけ渡す", () => {
    const first = deliverPresentScene(EMPTY_PRESENT_SCENE_MEMORY, sceneWith({ solo: SOLO }))
    expect(first.delivery.estimateFit).toEqual({ solo: SOLO })

    const same = deliverPresentScene(first.memory, sceneWith({ solo: { ...SOLO, count: 29 } }))
    expect(same.delivery.estimateFit).toBe(undefined)

    const crossed = deliverPresentScene(
      same.memory,
      sceneWith({ solo: SOLO, delegated: DELEGATED }),
    )
    expect(crossed.delivery.estimateFit).toEqual({ solo: SOLO, delegated: DELEGATED })

    const moved = deliverPresentScene(
      crossed.memory,
      sceneWith({ solo: { ...SOLO, ratio: 0.9 }, delegated: DELEGATED }),
    )
    expect(moved.delivery.estimateFit).not.toBe(undefined)
  })

  it("どちらの群も下限に満たなければ渡さない", () => {
    const decided = deliverPresentScene(EMPTY_PRESENT_SCENE_MEMORY, sceneWith({}))
    expect(decided.delivery.estimateFit).toBe(undefined)
    expect(presentSceneKinds(decided.delivery)).not.toContain("estimate-fit")
  })
})

describe("見積もりの当たり（文面）", () => {
  it("決まった語と数の1行で、下限に満たない群は文から外す", () => {
    expect(presentSceneNote({ estimateFit: { delegated: DELEGATED, solo: SOLO } })).toContain(
      "- 見積もりの当たり: 委譲あり 直近12件で実際は見込みの上限の1.4倍（範囲に入ったのは5件）、委譲なし 直近30件で0.8倍（21件）",
    )
    expect(presentSceneNote({ estimateFit: { solo: SOLO } })).toContain(
      "- 見積もりの当たり: 委譲なし 直近30件で実際は見込みの上限の0.8倍（範囲に入ったのは21件）",
    )
    expect(presentSceneNote({ estimateFit: {} })).toBe("")
  })

  it("種類の語は estimate-fit", () => {
    expect(presentSceneKinds({ estimateFit: { solo: SOLO } })).toEqual(["estimate-fit"])
  })
})
