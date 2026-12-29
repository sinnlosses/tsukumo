import { entries } from "remeda"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import {
  fadeToHead,
  followToTail,
  keepReadingPlace,
  READ_PLACES,
  REPORT_FOLLOW_ROOM,
  REPORT_FOLLOW_VIEWPORTS,
  stopByWheel,
} from "./report-follow-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: レポートを書いているあいだの追従・完了したときのフェード・読んでいる場所（`report-follow` の同名の流れを WebKit で流す）
// 場面: `report-follow`。期待値は撮らず、毎フレームの位置で判定する
// 残す理由: 実寸（WebKit は中身が増えたときの自動の位置合わせを持たず、入力より先に位置を動かす）

test.use({ browserName: "webkit" })

for (const viewport of REPORT_FOLLOW_VIEWPORTS) {
  test.describe(`レポートの追従（${viewport}）`, () => {
    const room = { ...REPORT_FOLLOW_ROOM, scenario: "report-follow-webkit", viewport }

    test("下端を見ていれば、末尾まで滑らかに追従する", async ({ run }) => {
      await followToTail(await run.open(room))
    })

    test("末尾を見ていれば、完了したとき、消えているあいだに頭へ移る", async ({ run }) => {
      await fadeToHead(await run.open(room))
    })

    test("追従の最中にホイールを上へ回すと止まる", async ({ run }) => {
      await stopByWheel(await run.open(room))
    })

    for (const [name, text] of entries(READ_PLACES)) {
      test(`${name}を読んでいれば、完了しても動かない`, async ({ run }) => {
        await keepReadingPlace(await run.open(room), text)
      })
    }
  })
}
