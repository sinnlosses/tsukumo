import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import { expectBlockGapsOnGrid, spacingScenario } from "./spacing-grid.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: レポートの部品どうしのあき（本文の隣り合う部品のあきが、縦の格子 12px の倍数になる）
// 場面: `notation`・`long-report-quick`・`report-blocks`・`report-caption`・`report-chart`・`report-matrix`・`report-svg`・
//   `report-before-after`・`report-task-verdict`・`report-meter`
// 残す理由: 実寸（あきは実ブラウザでしか測れない。期待値は撮らず、外れた部品の組とあきを差分に出す）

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
