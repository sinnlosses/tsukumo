import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import {
  COMPOSER_UNDO_ROOM,
  undoAfterSendingInEditor,
  undoAfterSendingInTextArea,
  undoRedoAfterCompletionInTextArea,
} from "./composer-undo-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// 補完のあとの ⌘Z・⌘⇧Z を Chromium で（docs/architecture/testing.md「E2E のシナリオの一覧」）。
// マークダウンエディタの送ったあとの ⌘Z もここで見る。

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
