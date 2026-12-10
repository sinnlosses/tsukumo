import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { Locator } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { runSubprocess } from "../fixture/subprocess.ts"
import { expect, type ScenarioRun, test } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"

export const WATCHED_REGIONS = ["screen-nav"] as const satisfies readonly E2eRegion[]

// 流れ: 歯車の設定のワークフローのサーフェス（「…」から外してバッジから足し、保存すると、並び全体の書き込みが `tw config set` まで届く。
//   保存の前は書かない。2本目はつかむ点で Space・↓・Space と打って並べ替え、Esc はつかむ前へ戻してダイアログを閉じず、Space でページも送られない。
//   3本目は選択を替えて保存すると、値そのままの書き込みが届く）
// 場面: 名指し無し（`opening` のみ）。部屋を開いたあと cwd を `git init` して `.tw/config.toml` を置く足場。
//   読み取りの応答だけを差し替え、書き込みは取り込みの `bin/tw` を本物のまま起こす。期待値は撮らず、断りの理由が欄の下に出るかで判定する
// 残す理由: 流れ・往復・入力（2本目）

/** サーバが `tw` 1回を待つ上限（`TW_TIMEOUT_MS`）。 */
const TW_TIMEOUT_MS = 5000

/** 書き込み1回のサーバの最悪: `tw config set` と、読み直しの `tw` 最大2回（schema・config）が各々上限まで掛かる。 */
const WRITE_ROUND_TRIP_TIMEOUT_MS = TW_TIMEOUT_MS * 3

/** 取り込みの `tw config set` が、並びの候補に無い名前を断るときの理由の一部。 */
const REJECTED_NAME_REASON = "候補にも今の値にも無い名前"

/** 取り込みの `tw config set shell_write_guard` が、`tw`・`project` 以外の値を断るときの理由の一部。 */
const REJECTED_CHOICE_REASON = "のどちらか"

test.describe("ワークフローの設定", () => {
  test("外して足して保存すると、並び全体の書き込みが tw まで届く", async ({ run }) => {
    const { room, dialog } = await openWorkflowFace(
      run,
      "workflow-setting-steps",
      [stepsField(["架空:甲", "架空:乙"])],
      firstStepMenu,
    )

    await dialog.getByRole("button", { name: "架空の甲 の操作" }).click()
    await dialog.getByRole("menuitem", { name: "並びから外す" }).click()
    await dialog.getByRole("button", { name: "架空の丙 を並びの最後に足す" }).click()

    await expectWrittenAfterSave(room, dialog)
  })

  // Space でページが送られないこと、つかんでいるあいだの Esc でダイアログが閉じないことは、実ブラウザの既定の動きで決まる。
  test("つかむ点で Space・↓・Space と打つと並びが変わり、Esc はつかむ前へ戻してダイアログを閉じない", async ({
    run,
  }) => {
    const { room, dialog } = await openWorkflowFace(
      run,
      "workflow-setting-keyboard",
      [stepsField(["架空:甲", "架空:乙", "架空:丙"])],
      firstStepMenu,
    )
    const order = (): Promise<string[]> =>
      dialog
        .getByRole("list", { name: "スキルの並び" })
        .getByRole("listitem")
        .evaluateAll((items) =>
          items.map((item) => item.querySelector("p span")?.textContent ?? ""),
        )
    // Astryx のボタンが置く空の `status`（読み上げ用の領域）は数えない。
    const announcement = dialog.getByRole("status").filter({ hasText: /\S/u })
    const scrolled = (): Promise<number> =>
      room.page.evaluate(
        () =>
          window.scrollY +
          Array.from(document.querySelectorAll("dialog *")).reduce(
            (sum, element) => sum + element.scrollTop,
            0,
          ),
      )
    const scrolledBefore = await scrolled()

    await dialog.getByRole("button", { name: "架空の甲 を動かす（↑↓ キーでも）" }).focus()
    await room.page.keyboard.press("Space")
    await room.page.keyboard.press("ArrowDown")
    await room.page.keyboard.press("Escape")

    expect(await dialog.isVisible()).toBe(true)
    expect(await order()).toEqual(["架空の甲", "架空の乙", "架空の丙"])
    expect(await announcement.textContent()).toBe("架空の甲 を 1 番目へ戻した")

    await room.page.keyboard.press("Space")
    await room.page.keyboard.press("ArrowDown")
    await room.page.keyboard.press("Space")

    expect(await order()).toEqual(["架空の乙", "架空の甲", "架空の丙"])
    expect(await announcement.textContent()).toBe("架空の甲 を 2 番目へ置いた")
    expect(
      await dialog
        .getByRole("button", { name: "架空の甲 を動かす（↑↓ キーでも）" })
        .evaluate((element) => element === document.activeElement),
    ).toBe(true)
    expect(await scrolled()).toBe(scrolledBefore)
    expect(await dialog.getByRole("menu").count()).toBe(0)

    await expectWrittenAfterSave(room, dialog)
  })

  test("選択を替えて保存すると、値そのままの書き込みが tw まで届く", async ({ run }) => {
    const { room, dialog } = await openWorkflowFace(
      run,
      "workflow-setting-choice",
      [guardField()],
      (face) => face.getByRole("radiogroup", { name: "架空の判定" }),
    )

    await dialog.getByRole("radio", { name: /架空の値/u }).check()

    await expectWrittenAfterSave(room, dialog, REJECTED_CHOICE_REASON)
  })
})

/**
 * 読み取りの応答だけを架空のスキルの並びの面に差し替える。
 * 書き込みは本物の `tw config set` まで届き、候補に無い名前として断られる理由が欄の下に出ることで、往復を確かめる。
 */
async function openWorkflowFace(
  run: ScenarioRun,
  scenario: string,
  fields: readonly object[],
  ready: (dialog: Locator) => Locator,
): Promise<{ readonly room: ScenarioRoom; readonly dialog: Locator }> {
  const room = await run.open({ scenario, scene: "none", viewport: "wide", domRoots: [] })
  expect((await runSubprocess("git", ["init", "-q"], { cwd: room.cwd })).exitCode).toBe(0)
  mkdirSync(join(room.cwd, ".tw"), { recursive: true })
  writeFileSync(join(room.cwd, ".tw", "config.toml"), 'verify = "なし"\n', "utf8")
  await room.page.route("**/rpc/workflowSetting/read**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        json: {
          kind: "available",
          repository: { worktreeName: "架空の作業ツリー", configPath: "/架空/.tw/config.toml" },
          sections: [{ heading: { kind: "none" }, fields }],
        },
      }),
    }),
  )

  await room.page.locator('button[aria-label="設定"][aria-haspopup="dialog"]').click()
  const dialog = room.page.getByRole("dialog", { name: "設定" })
  await room.revealAfterResponse(ready(dialog), {
    response: "workflowSetting/read",
    baseline: {
      kind: "after-act",
      act: () => dialog.getByRole("button", { name: "ワークフロー" }).click(),
    },
  })
  return { room, dialog }
}

function stepsField(current: readonly string[]): object {
  return {
    kind: "steps",
    key: "steps",
    label: "スキルの並び",
    description: "架空の説明",
    values: [
      { value: "架空:甲", label: "甲", title: "架空の甲", description: "" },
      { value: "架空:乙", label: "乙", title: "架空の乙", description: "" },
      { value: "架空:丙", label: "丙", title: "架空の丙", description: "" },
    ],
    current,
  }
}

/** 取り込みの schema が返す `shell_write_guard` と同じキーで、候補に `tw` の断る値（`架空`）を足した選択の欄。 */
function guardField(): object {
  return {
    kind: "choice",
    key: "shell_write_guard",
    label: "架空の判定",
    description: "架空の説明",
    values: [
      { value: "tw", label: "tw が止める", description: "" },
      { value: "架空", label: "架空の値", description: "" },
    ],
    current: "tw",
  }
}

function firstStepMenu(dialog: Locator): Locator {
  return dialog.getByRole("button", { name: "架空の甲 の操作" })
}

async function expectWrittenAfterSave(
  room: ScenarioRoom,
  dialog: Locator,
  reason: string = REJECTED_NAME_REASON,
): Promise<void> {
  await room.page.clock.runFor(50)
  expect(await dialog.getByText(reason, { exact: false }).count()).toBe(0)

  await dialog.getByRole("button", { name: "保存" }).click()

  await expect
    .poll(
      async () => {
        await room.page.clock.runFor(50)
        return dialog.getByText(reason, { exact: false }).count()
      },
      { timeout: WRITE_ROUND_TRIP_TIMEOUT_MS },
    )
    .toBe(1)
}
