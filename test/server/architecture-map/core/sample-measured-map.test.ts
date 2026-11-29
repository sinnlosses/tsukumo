import { describe, expect, it } from "vitest"

import { architectureMapSchema } from "../../../../src/shared/architecture-map/architecture-map.ts"
import { sampleMeasuredMap } from "../sample-map.ts"

describe("sampleMeasuredMap", () => {
  it("地図の契約に沿って読め、知らない種類は unknown に畳まれる", () => {
    const map = architectureMapSchema.parse(sampleMeasuredMap())

    expect(map.measures?.signs.map((sign) => sign.kind)).toEqual([
      "cycle",
      "hidden-coupling",
      "unstable-base",
      "reason-gap",
      "unknown",
    ])
  })
})
