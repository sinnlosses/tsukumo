import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import {
  COMPOSER_UNDO_ROOM,
  undoAfterSendingInEditor,
  undoAfterSendingInTextArea,
  undoRedoAfterCompletionInTextArea,
} from "./composer-undo-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 補完のあとの元に戻す（素の `<textarea>` で補完して送ったあとの ⌘Z で送る前の文が戻らない・
//   ⌘Z と ⌘⇧Z で打っていない字が入らない。エディタでも送った文が戻らない）
// 場面: 名指し無し（`opening` のコマンド一覧に打つ・送ると `report`）。期待値は撮らず、入力欄の字で判定する
// 残す理由: 入力（ブラウザの元に戻す履歴）

test.use({ browserName: "chromium" })

test("補完して送ったあとに打った字を ⌘Z で戻しても、送る前の文が入力欄に戻らない", async ({
  run,
}) => {
  await undoAfterSendingInTextArea(
    await run.open({ ...COMPOSER_UNDO_ROOM, scenario: "composer-undo-chromium" }),
  )
})

test("補完のあとに打って ⌘Z・⌘⇧Z を押しても、打っていない字が入らない", async ({ run }) => {
  await undoRedoAfterCompletionInTextArea(
    await run.open({ ...COMPOSER_UNDO_ROOM, scenario: "composer-undo-chromium" }),
  )
})

test("マークダウンエディタで補完して送ったあとに打った字を ⌘Z で戻しても、送った文が戻らない", async ({
  run,
}) => {
  await undoAfterSendingInEditor(
    await run.open({ ...COMPOSER_UNDO_ROOM, scenario: "composer-undo-chromium" }),
  )
})
