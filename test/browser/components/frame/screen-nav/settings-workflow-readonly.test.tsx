import { fireEvent, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { WorkflowSettingView } from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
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

// 設定のダイアログの「ワークフロー」の面の、読み取り専用（`readonly`）の欄。
// 入力を置かず、名前・説明・値だけを schema の順に描き、下書きや帯の数に入れない。
// 欄が全部読み取り専用の設定のセクションは、名前と値の一覧にする。

afterEach(tearDownWorkflowFace)

const VIEW: WorkflowSettingView = {
  kind: "available",
  repository: REPOSITORY,
  sections: [
    {
      heading: { kind: "none" },
      fields: [
        {
          kind: "steps",
          key: "steps",
          label: "スキルの並び",
          description: "架空の並びの説明",
          values: [
            { value: "架空:甲", label: "甲", title: "架空の甲", description: "" },
            { value: "架空:乙", label: "乙", title: "架空の乙", description: "" },
          ],
          current: ["架空:甲", "架空:乙"],
        },
        {
          kind: "readonly",
          key: "tracker",
          label: "架空の固定",
          description: "架空の固定の説明",
          current: "架空の固定値",
        },
        {
          kind: "command",
          key: "verify",
          label: "架空のコマンド",
          description: "架空のコマンドの説明",
          current: "架空の検証",
        },
        {
          kind: "readonly",
          key: "project",
          label: "架空の未設定",
          description: "",
          current: "-",
        },
      ],
    },
  ],
}

function bandText(): string | null {
  return typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent
}

function isDisabled(name: "保存" | "キャンセル"): boolean {
  return bandButton(name).getAttribute("aria-disabled") === "true"
}

function readonlyField(label: string): HTMLElement {
  const head = within(dialog()).getByText(label, { selector: "p" })
  return typedElement(head.closest("div")?.parentElement ?? null, HTMLElement, "読み取り専用の欄")
}

describe("設定のダイアログの「ワークフロー」の面（読み取り専用）", () => {
  it("読み取り専用の欄を schema の順に、名前・説明・値で出す", async () => {
    renderWorkflowFace(() => rpcOutput(VIEW))
    await stepList()

    const labels = Array.from(dialog().querySelectorAll("p, label"))
      .map((element) => element.textContent)
      .filter((text) =>
        ["スキルの並び", "架空の固定", "架空のコマンド", "架空の未設定"].includes(text ?? ""),
      )
    expect(labels).toEqual(["スキルの並び", "架空の固定", "架空のコマンド", "架空の未設定"])
    expect(readonlyField("架空の固定").textContent).toContain("架空の固定の説明")
    expect(readonlyField("架空の固定").textContent).toContain("架空の固定値")
    expect(readonlyField("架空の未設定").textContent).toContain("-")
  })

  it("読み取り専用の欄には入力・ラジオ・ボタンを置かない", async () => {
    renderWorkflowFace(() => rpcOutput(VIEW))
    await stepList()

    const field = readonlyField("架空の固定")
    expect(within(field).queryAllByRole("textbox")).toEqual([])
    expect(within(field).queryAllByRole("radio")).toEqual([])
    expect(within(field).queryAllByRole("button")).toEqual([])
    expect(field.querySelector("input, textarea, button")).toBeNull()
  })

  it("何も触らなければ帯は押せず、並びを動かしても帯は「並びを変えた」で書く欄にも読み取り専用を数えない", async () => {
    const sent = renderWorkflowFace(() => rpcOutput(VIEW))
    await stepList()

    expect(isDisabled("保存")).toBe(true)
    expect(isDisabled("キャンセル")).toBe(true)
    expect(bandText()).toBe("キャンセル保存")

    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
    expect(bandText()).toBe("● 並びを変えた未保存の変更 1件キャンセル保存")
    expect(isDisabled("保存")).toBe(false)

    fireEvent.click(bandButton("保存"))
    await waitFor(() => {
      expect(setCommands(sent).map((command) => ("key" in command ? command.key : ""))).toEqual([
        "steps",
      ])
    })
  })

  it("欄が全部読み取り専用の群は、名前と値の対を欄の数だけ一覧に並べ、入力も操作も置かない", async () => {
    renderWorkflowFace(() => rpcOutput(groupedView({ flow: "script", steps: ["架空:甲"] })))
    await stepList()

    const fixed = within(dialog()).getByRole("group", { name: "架空の固定値" })

    expect(
      within(fixed)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["架空の同期先", "架空の主ブランチ"])
    expect(
      within(fixed)
        .getAllByRole("definition")
        .map((value) => value.textContent),
    ).toEqual(["架空の値架空の同期先の説明", "架空の枝架空の主ブランチの説明"])
    expect(fixed.querySelector("input, textarea, button")).toBeNull()
  })

  it("一覧にするかは欄の種類だけで決め、種類の混ざる設定のセクションの読み取り専用は行のまま描く", async () => {
    renderWorkflowFace(() =>
      rpcOutput({
        kind: "available",
        repository: REPOSITORY,
        sections: [
          {
            heading: { kind: "none" },
            fields: [
              {
                kind: "command",
                key: "verify",
                label: "架空のコマンド",
                description: "",
                current: "架空の検証",
              },
              {
                kind: "readonly",
                key: "tracker",
                label: "架空の固定",
                description: "",
                current: "架空の固定値",
              },
            ],
          },
          {
            heading: { kind: "shown", label: "架空の見出し" },
            fields: [
              {
                kind: "readonly",
                key: "架空の鍵",
                label: "架空の名前",
                description: "",
                current: "架空の中身",
              },
            ],
          },
        ],
      } satisfies WorkflowSettingView),
    )
    await within(dialog()).findByText("架空の中身")

    expect(
      within(dialog())
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["架空の名前"])
    expect(readonlyField("架空の固定").textContent).toContain("架空の固定値")
  })

  it("読み取り専用の欄だけの面でも、保存の帯は押せない", async () => {
    renderWorkflowFace(() =>
      rpcOutput({
        kind: "available",
        repository: REPOSITORY,
        sections: [
          {
            heading: { kind: "none" },
            fields: [
              {
                kind: "readonly",
                key: "tracker",
                label: "架空の固定",
                description: "架空の固定の説明",
                current: "架空の固定値",
              },
            ],
          },
        ],
      } satisfies WorkflowSettingView),
    )

    await within(dialog()).findByText("架空の固定値")

    expect(isDisabled("保存")).toBe(true)
    expect(isDisabled("キャンセル")).toBe(true)
  })
})
