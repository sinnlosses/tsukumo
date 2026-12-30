import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import {
  COMPOSER_UNDO_ROOM,
  undoAfterSendingInTextArea,
  undoRedoAfterCompletionInTextArea,
} from "./composer-undo-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 補完のあとの元に戻す（`composer-undo-chromium` の素の `<textarea>` の2つを WebKit で流す。
//   WebKit は打鍵をまとめて1手にするので、手数でなく入らない字で判定する）
// 場面: 名指し無し（`opening` のコマンド一覧に打つ・送ると `report`）。期待値は撮らず、入力欄の字で判定する
// 残す理由: 入力（WebKit の元に戻す履歴。Safari のエンジン）

test.use({ browserName: "webkit" })

test("補完して送ったあとに打った字を ⌘Z で戻しても、送る前の文が入力欄に戻らない", async ({
  run,
}) => {
  await undoAfterSendingInTextArea(
    await run.open({ ...COMPOSER_UNDO_ROOM, scenario: "composer-undo-webkit" }),
  )
})

test("補完のあとに打って ⌘Z・⌘⇧Z を押しても、打っていない字が入らない", async ({ run }) => {
  await undoRedoAfterCompletionInTextArea(
    await run.open({ ...COMPOSER_UNDO_ROOM, scenario: "composer-undo-webkit" }),
  )
})
