import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import {
  findAcrossTurns,
  findInsideClosedFold,
  FOLD_FIND_ROOM,
  TURN_FIND_ROOM,
} from "./fold-find-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 閉じた畳みの中の語へのページ内検索（`report-main-view` の同名の流れを WebKit で流す）・
//   複数のやり取りが並ぶ画面で、畳んだカードの依頼と結論、最新でない全文の本文にページ内検索が当たる
// 場面: `report-caption`（閉じた畳みの表）・`turn-fold`。期待値は撮らず、window.find の当たりで判定する
// 残す理由: 実ブラウザの検索（WebKit の hidden="until-found"）

test.use({ browserName: "webkit" })

test("閉じた畳みの中の語にページ内検索が当たる", async ({ run }) => {
  await findInsideClosedFold(await run.open({ ...FOLD_FIND_ROOM, scenario: "fold-find-webkit" }))
})

test("畳んだカードと最新でない全文にもページ内検索が当たる", async ({ run }) => {
  await findAcrossTurns(await run.open({ ...TURN_FIND_ROOM, scenario: "fold-find-turns-webkit" }))
})
