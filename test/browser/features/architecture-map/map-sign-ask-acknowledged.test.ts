import { describe, expect, it } from "vitest"

import { signAskDraftOf } from "../../../../src/browser/features/architecture-map/map-sign-ask.ts"
import type { MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"

const base: MapViewBox = {
  id: "alpha",
  title: "アルファ",
  level: 2,
  external: false,
  hasChildren: false,
  paths: [],
  problems: [],
  signCount: { total: 1, byKind: { "reason-gap": 1 } },
  signs: [{ kind: "reason-gap", boxes: ["alpha"], commits: 2, remedies: ["link-adr"] }],
}

describe("兆候について聞く下書きと承知した兆候", () => {
  it("承知した兆候の理由と種類は入らない", () => {
    const draft = signAskDraftOf({
      ...base,
      acknowledged: [
        {
          kind: "unstable-base",
          boxes: ["alpha"],
          remedies: ["separate-stable-part"],
          dependents: 3,
          commits: 5,
          reason: "架空の理由",
          acknowledgedCount: 3,
        },
      ],
    })

    expect(draft).toBe(signAskDraftOf(base))
    expect(draft).not.toContain("架空の理由")
    expect(draft).not.toContain("不安定な基盤")
  })
})
