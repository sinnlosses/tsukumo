import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { putOverviews, renderSessionSidebar } from "../../../session-sidebar-harness.tsx"

describe("SessionSidebar の claude の件数", () => {
  it("動作と休止の件数を下端に出し、休止の数に合わせて変わり、終わった件は数えない", () => {
    renderSessionSidebar([
      fakeSessionOverview(1),
      fakeSessionOverview(2),
      fakeSessionOverview(3, { claude: "dormant" }),
      fakeSessionOverview(4, { claude: "ended" }),
    ])
    expect(screen.getByText("claude 2 件").title).toBe("2 件が動作・1 件が休止")

    putOverviews([
      fakeSessionOverview(1),
      fakeSessionOverview(2, { claude: "dormant" }),
      fakeSessionOverview(3, { claude: "dormant" }),
      fakeSessionOverview(4, { claude: "ended" }),
    ])
    expect(screen.getByText("claude 1 件").title).toBe("1 件が動作・2 件が休止")
  })
})
