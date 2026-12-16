// 閉じた畳みの中の語にページ内検索（window.find。⌘F と同じ検索）が当たる手順。Chromium と WebKit の E2E が開いた部屋で同じ手順を流す。

import { expect } from "./room-fixture.ts"
import type { ScenarioOptions, ScenarioRoom } from "./scenario-open.ts"

/** 手順が要る部屋の形（`report-caption` に、閉じた畳みの表がある）。名前だけをファイルごとに変える。 */
export const FOLD_FIND_ROOM = {
  scene: "report-caption",
  viewport: "wide",
  domRoots: [],
} as const satisfies Omit<ScenarioOptions, "scenario">

/** 閉じた畳みの中身は until-found で、中の語に window.find が当たる。 */
export async function findInsideClosedFold(room: ScenarioRoom): Promise<void> {
  await room.waitForEvent("turn-finished")
  const found = await room.page.evaluate(() => {
    const fold = document.querySelector("[hidden='until-found']")
    // window.find は TS の lib に無い。検索の開始位置に左右されないよう、末尾から先頭へ回り込む（第2引数）
    const hit: unknown = Reflect.apply(Reflect.get(window, "find"), window, [
      "架空の c",
      false,
      false,
      true,
    ])
    return { hidden: fold !== null, hit }
  })
  expect(found).toEqual({ hidden: true, hit: true })
}
