import type { Browser, Page } from "playwright-core"
import { z } from "zod"

import { expect, test } from "./room-fixture.ts"
import { LONG_TOOL_OCCURRENCE, nowStatementOf } from "./work-strip-probe.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 作業の行が増えるたびの見た目の再計算が、増えた行のまわりだけで済む
// 場面: `work-strip-running`（1つ目の手順のあと8秒空き、2つ目から4つ目の手順が続けて届く。その3行の追加を数える）。
//   ブラウザの記録の `UpdateLayoutTree` が持つ要素数で判定する
// 残す理由: 実寸（どの規則が広い再計算を起こすかは、組み合わせた CSS を実ブラウザが解くまで決まらない）
//
// この場面はレポートを持たないので、レポートの中の要素どうしで初めて効く `:has()` の組は捕まえない。

/** 1回の再計算の要素数の上限。この場面では、画面の全体を計算し直すと 390 前後、増えた行のまわりだけなら 20 未満。 */
const RECALCULATED_ELEMENTS_LIMIT = 300

const traceSchema = z.object({
  traceEvents: z.array(
    z.object({
      name: z.string(),
      args: z.object({ elementCount: z.number().optional() }).optional(),
    }),
  ),
})

test.describe("見た目の再計算の範囲", () => {
  test("作業の行が増えても、1回に計算し直す要素は 300 未満", async ({ run, browser }) => {
    const room = await run.open({
      scenario: "style-recalculation",
      scene: "work-strip-running",
      viewport: "large",
      domRoots: [],
    })
    const statement = nowStatementOf(room.page)
    await expect(statement).toContainText("src/metric.ts")

    const counts = await recalculatedElementCounts(browser, room.page, async () => {
      await room.waitForEvent("tool-started", LONG_TOOL_OCCURRENCE)
      await expect(statement).toContainText("pnpm exec vitest run")
    })

    expect(counts.length).toBeGreaterThan(0)
    expect(Math.max(...counts)).toBeLessThan(RECALCULATED_ELEMENTS_LIMIT)
  })
})

/** `act` のあいだに起きた見た目の再計算の、1回ごとの要素数。 */
async function recalculatedElementCounts(
  browser: Browser,
  page: Page,
  act: () => Promise<void>,
): Promise<readonly number[]> {
  await browser.startTracing(page, { categories: ["devtools.timeline"] })
  await act()
  const trace = await browser.stopTracing()
  return traceSchema
    .parse(JSON.parse(trace.toString("utf8")))
    .traceEvents.filter((event) => event.name === "UpdateLayoutTree")
    .flatMap((event) => event.args?.elementCount ?? [])
}
