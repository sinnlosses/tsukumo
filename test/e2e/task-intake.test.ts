import { chmodSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { FAKE_BEADS_ISSUES_PATH } from "../../src/server/repository/adapter/beads/fake-beads.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = [
  "session-sidebar",
  "task-board",
] as const satisfies readonly E2eRegion[]

// 流れ: 受付（実行中のターンを止めずにサイドバーの欄から送り、登録が済むと行が消えて一覧に受付の印のドラフトが並び、一言が1回出る）
// 場面: `work-strip-running`（手順の実行中に送る）。cwd の `FAKE_BEADS_ISSUES_PATH` に空の一覧を置き、`TSUKUMO_TW` に架空の `tw` を指す
// 残す理由: 流れ（4.7）

const REQUEST_TEXT = "架空の受付の依頼"

/** 架空の `tw` は、この cwd からの相対パスのファイルが置かれるまで登録を終えない。 */
const RELEASE_PATH = ".tsukumo/release-intake"

/** 疑似セッションの原稿（`FAKE_INTAKE_DRAFT`）の一言。 */
const REACTION_LINE = "預かって、課題にしておいたよ。"

/** `config --json` に空の設定を返し、`new` で受付のドラフト1件を課題のファイルに書く `tw`。 */
const FAKE_TW = `#!${process.execPath}
const fs = require("node:fs")
const args = process.argv.slice(2)
if (args[0] === "config") {
  process.stdout.write(JSON.stringify({ keys: [] }))
  process.exit(0)
}
if (args[0] !== "new") {
  process.exit(1)
}
const valueOf = (name) => args[args.indexOf(name) + 1]
const intake = args.find((arg) => arg.startsWith("--intake-request=")).slice("--intake-request=".length)
const timer = setInterval(() => {
  if (!fs.existsSync(${JSON.stringify(RELEASE_PATH)})) {
    return
  }
  clearInterval(timer)
  const issues = ${JSON.stringify(FAKE_BEADS_ISSUES_PATH)}
  fs.writeFileSync(issues + ".writing", JSON.stringify([{
    id: "t-001",
    title: valueOf("--summary"),
    status: "deferred",
    created_at: "2026-01-14T00:00:00Z",
    dependencies: [],
    description: fs.readFileSync(0, "utf8"),
    metadata: { draft: "Y", intake_request: intake },
  }]))
  fs.renameSync(issues + ".writing", issues)
}, 50)
`

test.describe("受付", () => {
  test("実行中のターンを止めずに欄から送ると、登録のあと一覧に受付の印のドラフトが並び、一言が出る", async ({
    run,
  }, testInfo) => {
    // 成果物の置き場はリポジトリの中なので、拡張子で CommonJS と読ませる。
    const tw = testInfo.outputPath("fake-tw.cjs")
    writeFileSync(tw, FAKE_TW)
    chmodSync(tw, 0o755)
    const room = await run.open({
      scenario: "task-intake",
      scene: "work-strip-running",
      viewport: "ultrawide",
      showsSessionSidebar: true,
      domRoots: ["task-section"],
      twCommand: tw,
      cwdFiles: [{ path: FAKE_BEADS_ISSUES_PATH, content: "[]" }],
    })
    const page = room.page
    const panel = page.getByRole("region", { name: "受付" })
    const field = panel.getByRole("textbox", { name: "受付の依頼" })
    const strip = page.locator("[data-work-strip]")

    await panel.getByRole("button", { expanded: false }).click()
    await field.fill(REQUEST_TEXT)
    await panel.getByRole("button", { name: "受付へ" }).click()

    await expect(field).toHaveValue("")
    const pendingRow = panel.getByRole("listitem")
    await expect(pendingRow).toContainText("のドラフトにしている…")
    await expect(strip).toHaveAttribute("data-work-strip", "working")

    writeFileSync(path.join(room.cwd, RELEASE_PATH), "")

    await expect(pendingRow).toHaveCount(0)
    await expect(page.locator('[id^="task-row-"]')).toContainText("受付")
    await expect(page.getByText(REACTION_LINE)).toHaveCount(1)
    await expect(strip).toHaveAttribute("data-work-strip", "working")
  })
})
