import { describe, expect, it } from "vitest"

import { signAskDraftOf } from "../../../../../src/browser/features/architecture-map/domain/map-sign-ask.ts"
import type { MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"

function box(extra: Partial<MapViewBox>): MapViewBox {
  return {
    id: "alpha",
    title: "アルファ",
    level: 2,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

describe("兆候について聞く下書き", () => {
  it("種類ごとの件数と、根拠にある対処の類型が入る", () => {
    const text = signAskDraftOf(
      box({
        signCount: { total: 3, byKind: { cycle: 2, "reason-gap": 1 } },
        signs: [
          {
            kind: "cycle",
            boxes: ["alpha", "beta"],
            edges: [],
            commits: 4,
            remedies: ["split-boundary"],
          },
          { kind: "reason-gap", boxes: ["alpha"], commits: 2, remedies: ["link-adr"] },
        ],
      }),
    )
    expect(text).toBe(
      "循環依存 2件・理由の網羅 1件（対処: 境界の分割・決定の記録へのリンクの追加）について聞きたい",
    )
  })

  it("根拠が無い大のモジュールは件数だけで、改行を含まない", () => {
    const text = signAskDraftOf(
      box({ hasChildren: true, signCount: { total: 2, byKind: { cycle: 1, "unstable-base": 1 } } }),
    )
    expect(text).toBe("循環依存 1件・不安定な基盤 1件について聞きたい")
    expect(text).not.toContain("\n")
  })

  it("承知した兆候の理由と種類は入らない", () => {
    const reasonGap = box({
      signCount: { total: 1, byKind: { "reason-gap": 1 } },
      signs: [{ kind: "reason-gap", boxes: ["alpha"], commits: 2, remedies: ["link-adr"] }],
    })
    const draft = signAskDraftOf({
      ...reasonGap,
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

    expect(draft).toBe(signAskDraftOf(reasonGap))
    expect(draft).not.toContain("架空の理由")
    expect(draft).not.toContain("不安定な基盤")
  })
})
