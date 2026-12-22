import { fireEvent, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { WorkflowSettingChange } from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { typedElement } from "../../../../typed-element.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  bandButton,
  dialog,
  groupedView,
  menuItem,
  REPOSITORY,
  renderWorkflowFace,
  setCommands,
  stepList,
  tearDownWorkflowFace,
} from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面の、使う条件を満たさない欄。
// 並びは流れがスクリプトのときだけ使い、それ以外では1行に畳まれる。畳んでも下書きは残り、保存で書く。

afterEach(tearDownWorkflowFace)

const CONDITION = "架空の流れが「架空のスクリプト」のときだけ使う"

function flowSegment(label: string): HTMLElement {
  return within(within(dialog()).getByRole("radiogroup", { name: "架空の流れ" })).getByRole(
    "radio",
    { name: label },
  )
}

function stepsRow(): HTMLElement {
  return typedElement(
    within(dialog()).getByText("スキルの並び").closest(".screen-nav-settings-row"),
    HTMLElement,
    "畳んだ並びの行",
  )
}

function bandText(): string | null {
  return typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent
}

describe("設定のダイアログの「ワークフロー」の面（畳んだ欄）", () => {
  it("流れが別の流れのあいだ並びは1行に畳まれて操作が無く、流れを切り替えるとその場でカードが開き、戻すと畳まれる", async () => {
    renderWorkflowFace(() =>
      rpcOutput(groupedView({ flow: "pstack", steps: ["架空:甲", "架空:乙"] })),
    )
    await within(dialog()).findByText(CONDITION)

    expect(within(dialog()).queryByRole("list", { name: "スキルの並び" })).toBeNull()
    expect(stepsRow().textContent).toContain("架空の甲 → 架空の乙")
    expect(stepsRow().querySelector("button, input")).toBeNull()

    fireEvent.click(flowSegment("架空のスクリプト"))
    expect(await stepList()).toBeInstanceOf(HTMLElement)
    expect(within(dialog()).queryByText(CONDITION)).toBeNull()

    fireEvent.click(flowSegment("架空の別の流れ"))
    expect(within(dialog()).queryByRole("list", { name: "スキルの並び" })).toBeNull()
    expect(within(dialog()).getByText(CONDITION)).toBeInstanceOf(HTMLElement)
  })

  it("畳んだ選択の欄の値が選択肢に無ければ、1行は「不明な値: <値>」になる", async () => {
    renderWorkflowFace(() =>
      rpcOutput({
        kind: "available",
        repository: REPOSITORY,
        sections: [
          {
            heading: { kind: "none" },
            fields: [
              {
                kind: "choice",
                key: "flow",
                label: "架空の流れ",
                description: "",
                values: [
                  { value: "script", label: "架空のスクリプト", description: "" },
                  { value: "pstack", label: "架空の別の流れ", description: "" },
                ],
                current: "script",
              },
              {
                kind: "choice",
                key: "guard",
                label: "架空の選択",
                description: "",
                values: [{ value: "a", label: "甲", description: "" }],
                current: "unknown-cmt",
                when: { key: "flow", values: ["pstack"] },
              },
            ],
          },
        ],
      }),
    )
    await within(dialog()).findByText("架空の流れが「架空の別の流れ」のときだけ使う")

    const row = typedElement(
      within(dialog()).getByText("架空の選択").closest(".screen-nav-settings-row"),
      HTMLElement,
      "畳んだ選択の行",
    )
    expect(row.textContent).toContain("不明な値: unknown-cmt")
  })

  it("並びを変えてから畳むと、1行は下書きの並びで「● 変えた」が付き、帯に数えられ、保存で並びも書く", async () => {
    const sent = renderWorkflowFace(
      () => rpcOutput(groupedView({ flow: "script", steps: ["架空:甲", "架空:乙"] })),
      (): WorkflowSettingChange => ({
        kind: "view",
        view: groupedView({ flow: "pstack", steps: ["架空:乙"] }),
      }),
    )
    await stepList()

    fireEvent.click(menuItem("架空の甲", "並びから外す"))
    fireEvent.click(flowSegment("架空の別の流れ"))

    expect(within(dialog()).queryByRole("list", { name: "スキルの並び" })).toBeNull()
    expect(stepsRow().textContent).toContain("架空の乙")
    expect(stepsRow().textContent).not.toContain("架空の甲")
    expect(stepsRow().textContent).toContain("● 変えた")
    expect(bandText()).toBe("● 設定を変えた未保存の変更 2件キャンセル保存")

    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(setCommands(sent)).toEqual([
        { procedure: "workflowSetting.set", key: "flow", value: "pstack" },
        { procedure: "workflowSetting.set", key: "steps", value: JSON.stringify(["架空:乙"]) },
      ])
    })
  })
})
