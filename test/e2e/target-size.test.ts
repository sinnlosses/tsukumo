import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { git, initGitRepository } from "../fixture/git-repository.ts"
import { expectReadable } from "./readability-scan.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"
import {
  openTaskListRoomWithDrafts,
  openTaskListRoomWithRunningTask,
  READY_TASK_ID,
} from "./task-room.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 会話の画面の押す的と字（押せるものが 24x24 以上で名前を持つ・字が 12px 以上・コントラストが 4.5:1 以上。
//   文の中の inline の `<a>` と `role="button"` は大きさを問わない）
// 場面: `question-multi`・`turn-history`・`notation`・`work-plan-quick`・`report-task-verdict`・名指し無し（迎える画面とサイドバーとサイドシート）。
//   名指し無しのサイドシートでは、ドラフトの分類の札の3択・却下の理由の欄・下端の「仕分けを戻す」と「頼む」を走査する。
//   お伺いと迎える画面は 1024x768 で走査してから 1440x900 へビューポートを変えて走査し直す。
//   失敗の表示の走査は `turn-failure`、進み具合のプログレスバーの手順のボタンの走査は `work-strip` が持つ。
//   期待値は撮らず、`scanReadability` の走査結果で判定し、割れたものの名前と寸法を差分に出す
// 残す理由: 実寸（計算されたスタイル）

test.describe("会話の画面の押す的と字", () => {
  test("迎える画面とサイドバー、タスクのサイドシートの押せるもの・字が下限を割らない（medium と large）", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithRunningTask(run, "target-size-welcome", [], "medium")
    await room.page.getByRole("button", { name: "サイドバー", exact: true }).click()
    await room.page.locator('[data-region="sidebar"]').waitFor()
    await expectReadable(room.page)

    await room.page.locator(`#task-row-${READY_TASK_ID}`).click()
    await room.page
      .locator("#task-sheet")
      .getByRole("button", { name: /に頼む$/ })
      .waitFor()
    await expectReadable(room.page)

    await room.resize(VIEWPORTS.large)
    await room.page.getByRole("button", { name: /に頼む$/ }).waitFor()
    await expectReadable(room.page)
  })

  test("お伺いで選択肢を選んだあとの押せるもの・字が下限を割らない（medium と large）", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "target-size-inquiry",
      scene: "question-multi",
      viewport: "medium",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    await room.page.getByRole("checkbox").first().check()
    const answer = room.page.getByRole("button", { name: /これで答える/ })
    await expect.poll(() => answer.getAttribute("aria-disabled")).not.toBe("true")
    await expectReadable(room.page)

    await room.resize(VIEWPORTS.large)
    await expect.poll(() => answer.getAttribute("aria-disabled")).not.toBe("true")
    await expectReadable(room.page)
  })

  test("畳んだカードと、開いたあとに残る行が下限を割らない", async ({ run }) => {
    const room = await run.open({
      scenario: "target-size-folded-turn",
      scene: "turn-history",
      viewport: "large",
      domRoots: [],
    })
    // 開いたあとに届いた分は時計を止めた上では畳まれないので、読み直して最初から畳んだ形にする。
    await room.waitForEvent("turn-finished", 4)
    await room.page.reload({ waitUntil: "domcontentloaded" })
    const folded = room.page.getByRole("button", {
      name: "全文: 起動の手順を見直したい（架空の依頼）",
    })
    await expect.poll(() => folded.getAttribute("aria-expanded")).toBe("false")
    await expectReadable(room.page)

    await folded.click()
    await expect.poll(() => folded.getAttribute("aria-expanded")).toBe("true")
    await expectReadable(room.page)
  })

  for (const [name, scene] of [
    ["work-plan", "work-plan-quick"],
    ["verdict", "report-task-verdict"],
  ] as const) {
    test(`レポートのワークプランと検証の字が下限を割らない（${name}）`, async ({ run }) => {
      const room = await run.open({
        scenario: `target-size-report-${name}`,
        scene,
        viewport: "large",
        domRoots: [],
      })
      await room.waitForEvent("turn-finished")
      await expectReadable(room.page)
    })
  }
})

test.describe("サイドシートのドラフトの分類の押す的と字", () => {
  test("札の3択・却下の理由の欄・下端の帯の押せるもの・字が下限を割らない", async ({ run }) => {
    const room = await openTaskListRoomWithDrafts(run, "target-size-draft-sort", [])
    await room.page.getByRole("button", { name: "仕分ける", exact: true }).click()
    const sheet = room.page.getByRole("complementary", { name: /ドラフトを仕分ける/ })
    const groups = sheet.getByRole("radiogroup")
    await groups.nth(0).getByRole("radio", { name: "却下" }).click()
    await room.page.getByText("却下の理由").waitFor()
    await groups.nth(1).getByRole("radio", { name: "計画" }).click()
    await room.page.getByRole("button", { name: "仕分けを戻す" }).waitFor()
    await room.page.getByRole("button", { name: /を頼む$/ }).waitFor()
    await expectReadable(room.page)
  })
})

test.describe("レポートの押せるパスの押す的と字", () => {
  const LONG_PATH =
    "src/browser/components/page/conversation/components/main-view/markdown/report-notation.module.css"

  test("記法の一覧の字と、文の中で押せる部品になった git 管理下の長いパスが下限を割らない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "target-size-report-file-link",
      scene: "notation",
      viewport: "large",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")

    await initGitRepository(room.cwd)
    mkdirSync(join(room.cwd, dirname(LONG_PATH)), { recursive: true })
    writeFileSync(join(room.cwd, LONG_PATH), "")
    await git(room.cwd, "add", LONG_PATH)
    await git(room.cwd, "commit", "--quiet", "-m", "架空のファイル")
    const links = room.page.locator('[data-region="main"] span[role="button"]')
    // 時計が止まっているので、一覧の応答を React Query が配るのに要るタイマーは応答のあとで進める。
    await room.revealAfterResponse(links.nth(2), {
      response: "listFiles",
      baseline: {
        kind: "after-act",
        act: () => room.page.reload({ waitUntil: "domcontentloaded" }).then(() => undefined),
      },
    })
    expect(await links.count()).toBe(3)
    await expectReadable(room.page)
  })
})
