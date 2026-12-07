import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import { expectBlockGapsOnGrid, spacingScenario } from "./spacing-grid.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

const SCENES = [
  "notation",
  "long-report-quick",
  "report-chart",
  "report-blocks",
  "report-caption",
  "report-matrix",
  "report-svg",
  "report-before-after",
  "report-task-verdict",
  "report-meter",
]

test.describe("レポートの塊のあき", () => {
  for (const scene of SCENES) {
    test(`本文の隣り合う塊のあきが 12px の倍数になる（${scene}）`, async ({ run }) => {
      const room = await run.open(spacingScenario(scene))
      await room.waitForEvent("turn-finished")
      await expectBlockGapsOnGrid(room.page)
    })
  }
})
