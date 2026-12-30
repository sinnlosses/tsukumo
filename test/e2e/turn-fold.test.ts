import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import {
  closeFromStuckRow,
  foldOnlyAfterLeaving,
  markFollowsReading,
  openAndCloseAtTail,
  toggleByKeyboard,
  TURN_FOLD_ROOM,
  TURN_FOLD_VIEWPORTS,
} from "./turn-fold-procedure.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 畳んだやり取りを開閉しても押した行が動かず、古い全文は画面の外へ出てから畳まれる。キーだけでも開閉できる。やり取り欄の印はスクロールに追従する
// 場面: `turn-fold`（作業中のまま止まり、本文・完了・次の依頼があとから届く）。期待値は撮らず、行の位置で判定する
// 残す理由: 実寸・入力

for (const viewport of TURN_FOLD_VIEWPORTS) {
  test.describe(`やり取りの開閉と畳み（${viewport}）`, () => {
    const room = { ...TURN_FOLD_ROOM, scenario: "turn-fold", viewport }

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
      await toggleByKeyboard(await run.open(room), "Tab")
    })

    // 狭い幅はやり取り欄が引き出しの中にあり、送りながら印を読めない。
    if (viewport === "large") {
      test("やり取り欄の印がスクロールに追従する", async ({ run }) => {
        await markFollowsReading(await run.open(room))
      })
    }
  })
}
