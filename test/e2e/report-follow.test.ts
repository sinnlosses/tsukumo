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

// 流れ: レポートを書いているあいだは末尾へ滑らかに追従し、完了したらフェードで頭へ移る。上へ送って読んでいれば読んでいる場所を動かさない
// 場面: `report-follow`（部品が 120 ミリ秒間隔で届き、終わりのセリフのあとに間合いを置いて閉じる）。期待値は撮らず、毎フレームの位置で判定する
// 残す理由: 実寸・入力

for (const viewport of REPORT_FOLLOW_VIEWPORTS) {
  test.describe(`レポートの追従（${viewport}）`, () => {
    const room = { ...REPORT_FOLLOW_ROOM, scenario: "report-follow", viewport }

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
