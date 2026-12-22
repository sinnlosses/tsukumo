import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { WorkflowSettingChange } from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { goToHash } from "../../../location-hash.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  bandButton,
  dialog,
  menuItem,
  readCalls,
  renderWorkflowFace,
  setCommands,
  stepList,
  stepsView,
  tearDownWorkflowFace,
} from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面の未保存の下書き。
// 閉じる・別のページへ移る前に確かめ、選んだとおりに捨てるか保存する。

afterEach(() => {
  tearDownWorkflowFace()
  window.location.hash = ""
})

const AFTER = ["架空:乙", "架空:甲"]

function renderDirty(): ReturnType<typeof renderWorkflowFace> {
  return renderWorkflowFace(
    () => rpcOutput(stepsView(["架空:甲", "架空:乙"], 2)),
    (): WorkflowSettingChange => ({ kind: "view", view: stepsView(AFTER, 2) }),
  )
}

function isOpen(): boolean {
  return screen.queryByRole("navigation", { name: "設定の項目" }) !== null
}

function closeButton(): HTMLElement {
  return within(dialog()).getByRole("button", { name: "閉じる（Esc）" })
}

function confirmButton(name: string): HTMLElement {
  return within(screen.getByRole("alertdialog", { name: "未保存の変更" })).getByRole("button", {
    name,
  })
}

function confirm(): HTMLElement | null {
  return screen.queryByRole("alertdialog", { name: "未保存の変更" })
}

describe("設定のダイアログの「ワークフロー」の未保存", () => {
  it("下書きがあるとナビに点、下の帯に件数が出る", async () => {
    renderDirty()
    await stepList()
    const navItem = within(dialog()).getByRole("button", { name: /ワークフロー/u })
    expect(navItem.getAttribute("title")).toBeNull()

    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

    expect(navItem.getAttribute("title")).toBe("未保存の変更がある")
    expect(within(dialog()).getByText("未保存の変更 1件")).toBeDefined()
  })

  it("未保存で × を押すと確認が出て、捨てると書かずに閉じる", async () => {
    const sent = renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

    fireEvent.click(closeButton())

    expect(confirm()).not.toBeNull()
    expect(isOpen()).toBe(true)
    fireEvent.click(confirmButton("捨てて閉じる"))
    expect(isOpen()).toBe(false)
    expect(setCommands(sent)).toEqual([])
  })

  it("保存して閉じるを選ぶと、書いてから閉じる", async () => {
    const sent = renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

    fireEvent.click(closeButton())
    fireEvent.click(confirmButton("保存して閉じる"))

    await waitFor(() => {
      expect(isOpen()).toBe(false)
    })
    expect(setCommands(sent)).toEqual([
      { procedure: "workflowSetting.set", key: "steps", value: JSON.stringify(AFTER) },
    ])
  })

  it("未保存で別のページへ移ろうとすると確認が出て、捨てると移る", async () => {
    renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

    fireEvent.click(within(dialog()).getByRole("button", { name: "見た目" }))

    expect(confirm()).not.toBeNull()
    expect(
      within(dialog())
        .getByRole("button", { name: /ワークフロー/u })
        .getAttribute("aria-current"),
    ).toBe("page")
    fireEvent.click(confirmButton("捨てて移る"))
    expect(
      within(dialog()).getByRole("button", { name: "見た目" }).getAttribute("aria-current"),
    ).toBe("page")
    expect(confirm()).toBeNull()
  })

  it("未保存のまま戻る・進むで画面が替わると確認が出て、捨てると閉じる", async () => {
    renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

    goToHash("#character")

    expect(isOpen()).toBe(true)
    fireEvent.click(confirmButton("捨てて閉じる"))
    expect(isOpen()).toBe(false)
  })

  it("移る確認を出したまま画面が替わると、閉じる確認に替わる", async () => {
    renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
    fireEvent.click(within(dialog()).getByRole("button", { name: "見た目" }))

    goToHash("#character")

    expect(isOpen()).toBe(true)
    expect(confirmButton("捨てて閉じる")).toBeDefined()
  })

  it("未保存でなければ、確認を出さずに閉じる", async () => {
    renderDirty()
    await stepList()

    fireEvent.click(closeButton())

    expect(confirm()).toBeNull()
    expect(isOpen()).toBe(false)
  })

  it("下書きを「キャンセル」で戻したあとは、確認を出さずに閉じる", async () => {
    renderDirty()
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
    fireEvent.click(bandButton("キャンセル"))

    fireEvent.click(closeButton())

    expect(confirm()).toBeNull()
    expect(isOpen()).toBe(false)
  })

  describe("別の場所で同じ欄が変わっていた", () => {
    const ELSEWHERE = ["架空:丙", "架空:甲", "架空:乙"]

    function renderElsewhere(): {
      readonly sent: ReturnType<typeof renderWorkflowFace>
      readonly changeElsewhere: () => void
    } {
      let remote = ["架空:甲", "架空:乙"]
      const sent = renderWorkflowFace(
        () => rpcOutput(stepsView(remote)),
        (): WorkflowSettingChange => ({ kind: "view", view: stepsView(AFTER) }),
      )
      return {
        sent,
        changeElsewhere: () => {
          remote = ELSEWHERE
        },
      }
    }

    it("保存の回は書かず、欄の下に変わった先を添えて知らせ、下書きを残す", async () => {
      const { sent, changeElsewhere } = renderElsewhere()
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      changeElsewhere()

      fireEvent.click(bandButton("保存"))

      expect(
        await within(dialog()).findByText(
          "別の場所で変わった（今は 架空の丙 → 架空の甲 → 架空の乙）",
        ),
      ).toBeTruthy()
      expect(setCommands(sent)).toEqual([])
      expect(within(dialog()).getByText("未保存の変更 1件")).toBeDefined()
    })

    it("知らせのあともう一度保存すると、下書きの値で書く", async () => {
      const { sent, changeElsewhere } = renderElsewhere()
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      changeElsewhere()
      fireEvent.click(bandButton("保存"))
      await within(dialog()).findByText(/別の場所で変わった/u)

      fireEvent.click(bandButton("保存"))

      await waitFor(() => {
        expect(setCommands(sent)).toEqual([
          { procedure: "workflowSetting.set", key: "steps", value: JSON.stringify(AFTER) },
        ])
      })
    })

    it("食い違いが無ければ、下書きのある欄を1回書く", async () => {
      const { sent } = renderElsewhere()
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))

      fireEvent.click(bandButton("保存"))

      await waitFor(() => {
        expect(setCommands(sent)).toHaveLength(1)
      })
      expect(within(dialog()).queryByText(/別の場所で変わった/u)).toBeNull()
    })
  })

  describe("保存の最中", () => {
    function renderSaving(reply: WorkflowSettingChange): {
      readonly sent: ReturnType<typeof renderWorkflowFace>
      readonly finish: () => void
    } {
      let finish: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        finish = resolve
      })
      const sent = renderWorkflowFace(
        () => rpcOutput(stepsView(["架空:甲", "架空:乙"], 2)),
        async (): Promise<WorkflowSettingChange> => {
          await gate
          return reply
        },
      )
      return { sent, finish }
    }

    function workflowItem(): HTMLElement {
      return within(dialog()).getByRole("button", { name: /ワークフロー/u })
    }

    it("別のページを押しても確認を出さず、書けたあとに移り、書き込みは1回だけ", async () => {
      const { sent, finish } = renderSaving({ kind: "view", view: stepsView(AFTER, 2) })
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      fireEvent.click(bandButton("保存"))

      fireEvent.click(within(dialog()).getByRole("button", { name: "見た目" }))

      expect(confirm()).toBeNull()
      expect(workflowItem().getAttribute("aria-current")).toBe("page")
      finish()
      await waitFor(() => {
        expect(
          within(dialog()).getByRole("button", { name: "見た目" }).getAttribute("aria-current"),
        ).toBe("page")
      })
      expect(setCommands(sent)).toHaveLength(1)
    })

    it("× を押しても確認を出さず、書けたあとに閉じる", async () => {
      const { sent, finish } = renderSaving({ kind: "view", view: stepsView(AFTER, 2) })
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      fireEvent.click(bandButton("保存"))

      fireEvent.click(closeButton())

      expect(confirm()).toBeNull()
      expect(isOpen()).toBe(true)
      finish()
      await waitFor(() => {
        expect(isOpen()).toBe(false)
      })
      expect(setCommands(sent)).toHaveLength(1)
    })

    it("見える状態に戻ったときも窓にフォーカスが戻ったときも、読み直さない", async () => {
      const { finish } = renderSaving({ kind: "view", view: stepsView(AFTER, 2) })
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      fireEvent.click(bandButton("保存"))
      const before = readCalls().length

      fireEvent(document, new Event("visibilitychange", { bubbles: true }))
      fireEvent.focus(window)

      expect(readCalls()).toHaveLength(before)
      finish()
    })

    it("断られたら移らず、面に残って欄の下に理由が出る", async () => {
      const { finish } = renderSaving({
        kind: "failed",
        key: "steps",
        message: "架空の断りの理由",
      })
      await stepList()
      fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
      fireEvent.click(bandButton("保存"))
      fireEvent.click(within(dialog()).getByRole("button", { name: "見た目" }))

      finish()

      expect(await within(dialog()).findByText("架空の断りの理由")).toBeTruthy()
      expect(confirm()).toBeNull()
      expect(workflowItem().getAttribute("aria-current")).toBe("page")
    })
  })
})
