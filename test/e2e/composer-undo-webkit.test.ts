import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import {
  COMPOSER_UNDO_ROOM,
  undoAfterSendingInTextArea,
  undoRedoAfterCompletionInTextArea,
} from "./composer-undo-procedure.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// 補完のあとの ⌘Z・⌘⇧Z を WebKit（cmux の中身）で（docs/architecture/testing.md「E2E のシナリオの一覧」）。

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
