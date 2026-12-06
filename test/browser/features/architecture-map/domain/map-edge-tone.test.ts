import { describe, expect, it } from "vitest"

import { edgeToneOf } from "../../../../../src/browser/features/architecture-map/domain/map-edge-tone.ts"

describe("edgeToneOf", () => {
  it("兆候のレイヤーでは、指したエッジも薄い", () => {
    expect(edgeToneOf("sign", "actual", false, true)).toBe("faint")
  })

  it("ずれたエッジはどのレイヤーでも濃い", () => {
    expect(edgeToneOf("sign", "undeclared", false, false)).toBe("strong")
    expect(edgeToneOf("change", "undeclared", false, false)).toBe("strong")
  })
})
