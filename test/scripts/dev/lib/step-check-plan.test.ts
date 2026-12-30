import { describe, expect, it } from "vitest"

import { planStepCheck } from "../../../../scripts/dev/lib/step-check-plan.ts"

describe("planStepCheck", () => {
  it("変えたコードのファイルがあれば、関連の単体を足す", () => {
    expect(planStepCheck(["src/a.ts", "README.md"])).toEqual([
      { args: ["token-limit"], exclusive: false },
      { args: ["typecheck"], exclusive: true },
      { args: ["lint"], exclusive: true },
      { args: ["build"], exclusive: true },
      {
        args: ["test", "--related", "--without-unused-export", "src/a.ts"],
        exclusive: true,
      },
    ])
  })

  it("コードのファイルが無ければ、単体を打たない", () => {
    expect(planStepCheck(["README.md"]).map((command) => command.args)).toEqual([
      ["token-limit"],
      ["typecheck"],
      ["lint"],
      ["build"],
    ])
  })

  it("変更が無くても、錠の要らない token-limit を先頭に置く", () => {
    expect(planStepCheck([])[0]).toEqual({ args: ["token-limit"], exclusive: false })
  })
})
