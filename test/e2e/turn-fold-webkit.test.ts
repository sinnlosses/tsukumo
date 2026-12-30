import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import {
  closeFromStuckRow,
  foldOnlyAfterLeaving,
  openAndCloseAtTail,
  toggleByKeyboard,
  TURN_FOLD_ROOM,
  TURN_FOLD_VIEWPORTS,
} from "./turn-fold-procedure.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: やり取りの開閉と古い全文の畳み（`turn-fold` の同名の流れを WebKit で流す）
// 場面: `turn-fold`。期待値は撮らず、行の位置で判定する
// 残す理由: 実寸（WebKit は中身が増えたときの自動の位置合わせを持たず、スクロール位置の端数を切り捨てる）

test.use({ browserName: "webkit" })

for (const viewport of TURN_FOLD_VIEWPORTS) {
  test.describe(`やり取りの開閉と畳み（${viewport}）`, () => {
    const room = { ...TURN_FOLD_ROOM, scenario: "turn-fold-webkit", viewport }

    for (const motion of ["reduce", "no-preference"] as const) {
      test(`下端を見て開閉しても押した行が動かない（動き: ${motion}）`, async ({ run }) => {
        await openAndCloseAtTail(await run.open(room), motion)
      })
    }

    test("線に留まった行から閉じても動かない", async ({ run }) => {
      await closeFromStuckRow(await run.open(room))
    })

    test("読んでいる全文は畳まれず、画面の外へ出てから畳まれる", async ({ run }) => {
      await foldOnlyAfterLeaving(await run.open(room))
    })

    test("キーだけで開閉でき、フォーカスが残る", async ({ run }) => {
      // macOS の WebKit は、Option を添えた Tab でだけボタンへ移る。
      await toggleByKeyboard(await run.open(room), "Alt+Tab")
    })
  })
}
