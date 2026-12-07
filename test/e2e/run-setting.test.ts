import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// モデル・effort・許可モードの札（docs/architecture/testing.md「E2E のシナリオの一覧」）。
// 場面は名指しせず（`opening` のまま）。広いビューポートの入力欄の下の行で、
// クリック・キーボードで吊り下げのカードを開閉でき、選ぶと `session.setModel` 等のコマンドが流れることを確かめる。
// 中くらいのビューポート幅でも札は入力欄の1か所だけで、柱には出ない。
// 狭いビューポートでは入力欄の下の1行の印だけの札から同じコマンドが流れることを確かめる。
// 許可モードだけ変えて依頼を送ると、疑似の駆動はターンの頭で見届けだけを流すので、その見届けのあとも札が選んだ値のままなことを確かめる。
//
// 値が変わったかどうかは `waitForEvent` の回数ではなく `<select>` の value を見て判定する
// （`opening` の最初の一巡でも `session-info` が1回流れるため、回数を数える待ちは数えズレる）。

const ELAPSED_MS = 60_000

test.describe("モデル・effort・許可モードの札", () => {
  test("広いビューポートの入力欄で、クリックで吊り下げのカードが開き、選ぶと session.setModel が流れ、Esc で閉じる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "run-setting-model-selected",
      scene: "none",
      viewport: "wide",
      domRoots: ["dispatch"],
    })

    const combobox = room.page.getByRole("combobox", { name: /^モデル /u })
    await combobox.click()
    await room.page.getByRole("option", { name: "Sonnet" }).click()

    await expect
      .poll(() =>
        combobox.evaluate((element) => (element instanceof HTMLSelectElement ? element.value : "")),
      )
      .toBe("sonnet")

    await combobox.click()
    await room.page.getByRole("option", { name: "Fable" }).waitFor()
    await room.page.keyboard.press("Escape")
    await expect
      .poll(() => room.page.getByRole("option", { name: "Fable" }).isVisible())
      .toBe(false)

    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)

    await room.resize(VIEWPORTS.medium)
    await expect(room.page.getByRole("combobox", { name: /^effort /u })).toHaveCount(1)
    const effort = room.page.getByRole("combobox", { name: /^effort /u })
    await effort.click()
    const option = room.page.getByRole("option", { name: "High", exact: true })
    await option.waitFor()
    await option.click()
    await expect
      .poll(() =>
        effort.evaluate((element) => (element instanceof HTMLSelectElement ? element.value : "")),
      )
      .toBe("high")
  })

  test("狭いビューポート（390x844）の入力欄の下の1行で、印だけの札からモデル・effort・許可モードを選ぶと、それぞれのコマンドが流れ、札の名前と title に今の値が載る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "run-setting-phone-selected",
      scene: "none",
      viewport: "phone",
      domRoots: ["dispatch"],
    })
    const { page } = room

    const picks = [
      { label: /^モデル /u, option: "Sonnet", exact: false, value: "sonnet" },
      { label: /^effort /u, option: "High", exact: true, value: "high" },
      { label: /^許可モード /u, option: "プラン", exact: false, value: "plan" },
    ]
    for (const pick of picks) {
      const combobox = page.getByRole("combobox", { name: pick.label })
      await combobox.click()
      await page.getByRole("option", { name: pick.option, exact: pick.exact }).click()
      await expect
        .poll(() =>
          combobox.evaluate((element) =>
            element instanceof HTMLSelectElement ? element.value : "",
          ),
        )
        .toBe(pick.value)
      await expect(combobox).toHaveAttribute("title", new RegExp(pick.option, "u"))
      await expect(combobox).toHaveAccessibleName(new RegExp(pick.option, "u"))
    }

    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  test("許可モードだけを「全部許す」に変えて依頼を送ると、ターンが終わったあとも札は「全部許す」のまま", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "run-setting-permission-sent",
      scene: "none",
      viewport: "wide",
      domRoots: [],
    })
    const { page } = room

    const combobox = page.getByRole("combobox", { name: /^許可モード /u })
    await combobox.click()
    await page.getByRole("option", { name: "全部許す" }).click()
    const selectedValue = () =>
      combobox.evaluate((element) => (element instanceof HTMLSelectElement ? element.value : ""))
    await expect.poll(selectedValue).toBe("bypassPermissions")

    const textArea = page.locator("textarea")
    await textArea.fill("許可モードを変えて送る場面を見たい（架空の依頼）")
    await textArea.press("Meta+Enter")
    await room.waitForEvent("request")
    await room.waitForEvent("turn-finished")

    await expect.poll(selectedValue).toBe("bypassPermissions")
  })
})
