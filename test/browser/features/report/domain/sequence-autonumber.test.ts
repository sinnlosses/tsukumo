import { describe, expect, it } from "vitest"

import { withSequenceAutonumber } from "../../../../../src/browser/features/report/domain/sequence-autonumber.ts"

describe("withSequenceAutonumber", () => {
  it("sequenceDiagram の mermaid には autonumber を1つだけ足し、既にあるものと別の種類は変えない", () => {
    const numbered = "sequenceDiagram\n  autonumber\n  A ->> B: x"

    expect(withSequenceAutonumber("sequenceDiagram\n  A ->> B: x")).toBe(numbered)
    expect(withSequenceAutonumber(numbered)).toBe(numbered)
    expect(withSequenceAutonumber("stateDiagram-v2\n  [*] --> A")).toBe(
      "stateDiagram-v2\n  [*] --> A",
    )
  })
})
