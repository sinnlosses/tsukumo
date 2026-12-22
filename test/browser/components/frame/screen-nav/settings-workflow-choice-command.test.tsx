import { fireEvent, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type {
  WorkflowSettingChange,
  WorkflowSettingView,
} from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { typedElement } from "../../../../typed-element.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import type { SentCommand } from "../../../session-store.ts"
import {
  bandButton,
  dialog,
  menuItem,
  REPOSITORY,
  renderWorkflowFace,
  setCommands,
  stepList,
  tearDownWorkflowFace,
} from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面の、選択（`choice`）とコマンド（`command`）の欄。
// 欄は `workflowSetting.read` が返した形だけから描き、操作は下書きだけを変え、保存で欄ごとに `workflowSetting.set` を送る。

afterEach(tearDownWorkflowFace)

type MixedCurrent = {
  readonly steps: readonly string[]
  readonly guard: string
  readonly verify: string
}

const MIXED_BEFORE: MixedCurrent = {
  steps: ["架空:甲", "架空:乙"],
  guard: "alpha",
  verify: "架空の検証",
}

function mixedView(current: MixedCurrent): WorkflowSettingView {
  return {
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
            current: current.steps,
          },
          {
            kind: "choice",
            key: "guard",
            label: "架空の選択",
            description: "架空の選択の説明",
            values: [
              { value: "alpha", label: "架空のアルファ", description: "アルファの説明" },
              { value: "beta", label: "架空のベータ", description: "ベータの説明" },
            ],
            current: current.guard,
          },
          {
            kind: "command",
            key: "verify",
            label: "架空のコマンド",
            description: "架空のコマンドの説明",
            current: current.verify,
            off: "架空の打たない値",
          },
        ],
      },
    ],
  }
}

function renderMixed(onSet?: (command: SentCommand) => unknown): SentCommand[] {
  return renderWorkflowFace(() => rpcOutput(mixedView(MIXED_BEFORE)), onSet)
}

function guardGroup(): HTMLElement {
  return within(dialog()).getByRole("radiogroup", { name: "架空の選択" })
}

function segment(label: string): HTMLElement {
  return within(guardGroup()).getByRole("radio", { name: label })
}

function isChecked(label: string): boolean {
  return segment(label).getAttribute("aria-checked") === "true"
}

function commandBox(): HTMLInputElement {
  return within(dialog()).getByRole<HTMLInputElement>("textbox", { name: "架空のコマンド" })
}

function isSaveDisabled(): boolean {
  return bandButton("保存").getAttribute("aria-disabled") === "true"
}

function bandText(): string | null {
  return typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent
}

function faceText(): string {
  return dialog().textContent ?? ""
}

/** `earlier` が `later` より文書の前にある。 */
function precedes(earlier: string, later: string): boolean {
  const position = within(dialog())
    .getByText(earlier)
    .compareDocumentPosition(within(dialog()).getByText(later))
  return (position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

const UNKNOWN_DESCRIPTION = "選択肢に無い値。選び直すとその値は上書きされる"

function unknownChoiceView(
  current: string,
  values: readonly { readonly value: string; readonly label: string }[],
): WorkflowSettingView {
  return {
    kind: "available",
    repository: REPOSITORY,
    sections: [
      {
        heading: { kind: "none" },
        fields: [
          {
            kind: "choice",
            key: "guard",
            label: "架空の選択",
            description: "架空の選択の説明",
            values: values.map((option) => ({ ...option, description: `${option.label}の説明` })),
            current,
          },
        ],
      },
    ],
  }
}

describe("設定のダイアログの「ワークフロー」の面（選択肢に無い値）", () => {
  it("区切りボタンの欄でも、値が選択肢に無ければ「不明な値: <値>」を選んだ形で出し、口の下の1行がそれを言う", async () => {
    renderWorkflowFace(() =>
      rpcOutput(
        unknownChoiceView("x1", [
          { value: "a", label: "甲" },
          { value: "b", label: "乙" },
        ]),
      ),
    )
    await within(dialog()).findByRole("radiogroup", { name: "架空の選択" })

    expect(isChecked("不明な値: x1")).toBe(true)
    expect(isChecked("甲")).toBe(false)
    expect(faceText()).toContain(UNKNOWN_DESCRIPTION)
    expect(faceText()).not.toContain("甲の説明")
    expect(isSaveDisabled()).toBe(true)
  })

  it("プルダウンの欄でも、値が選択肢に無ければ先頭ではなく「不明な値: <値>」を選んだ形で出し、選び直すまで書かない", async () => {
    const sent = renderWorkflowFace(() =>
      rpcOutput(
        unknownChoiceView("unknown-flow", [
          { value: "a", label: "架空の長い名前のワークフロースクリプト" },
          { value: "b", label: "架空の長い名前のワークフロースクリプト（難しさで分ける）" },
        ]),
      ),
    )
    const select = await within(dialog()).findByRole<HTMLSelectElement>("combobox", {
      name: "架空の選択",
    })

    expect(select.value).toBe("unknown-flow")
    expect(select.selectedOptions[0]?.textContent).toContain("不明な値: unknown-flow")
    expect(faceText()).toContain(UNKNOWN_DESCRIPTION)
    expect(setCommands(sent)).toEqual([])
    expect(isSaveDisabled()).toBe(true)
  })
})

describe("設定のダイアログの「ワークフロー」の面（選択とコマンド）", () => {
  it("並び・選択・コマンドの欄を schema の順に出し、選択は区切りボタンで選んだ選択肢の説明だけを添える", async () => {
    renderMixed()
    await stepList()

    expect(precedes("スキルの並び", "架空の選択")).toBe(true)
    expect(precedes("架空の選択", "架空のコマンド")).toBe(true)
    expect(within(guardGroup()).getAllByRole("radio")).toHaveLength(2)
    expect(isChecked("架空のアルファ")).toBe(true)
    expect(faceText()).toContain("アルファの説明")
    expect(faceText()).not.toContain("ベータの説明")
    expect(commandBox().value).toBe("架空の検証")
  })

  it("区切りボタンを替えてもまだ書かず、説明が選んだ選択肢のものに替わり、帯の「保存」が押せるようになる", async () => {
    const sent = renderMixed()
    await stepList()
    expect(isSaveDisabled()).toBe(true)

    fireEvent.click(segment("架空のベータ"))

    expect(isChecked("架空のベータ")).toBe(true)
    expect(faceText()).toContain("ベータの説明")
    expect(faceText()).not.toContain("アルファの説明")
    expect(isSaveDisabled()).toBe(false)
    expect(setCommands(sent)).toEqual([])
    expect(bandText()).toBe("● 架空の選択を変えた未保存の変更 1件キャンセル保存")
  })

  it("テキストを替えて保存すると、欄のキーと入力した文字列で1回だけ書き、返った面で描き直す", async () => {
    const sent = renderMixed((): WorkflowSettingChange => ({
      kind: "view",
      view: mixedView({ ...MIXED_BEFORE, verify: "新しい検証" }),
    }))
    await stepList()

    fireEvent.change(commandBox(), { target: { value: "新しい検証" } })
    expect(setCommands(sent)).toEqual([])
    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(setCommands(sent)).toEqual([
        { procedure: "workflowSetting.set", key: "verify", value: "新しい検証" },
      ])
    })
    await waitFor(() => {
      expect(isSaveDisabled()).toBe(true)
    })
    expect(commandBox().value).toBe("新しい検証")
  })

  it("選択を保存すると、選んだ値をそのまま（JSON にせず）書く", async () => {
    const sent = renderMixed((): WorkflowSettingChange => ({
      kind: "view",
      view: mixedView({ ...MIXED_BEFORE, guard: "beta" }),
    }))
    await stepList()

    fireEvent.click(segment("架空のベータ"))
    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(setCommands(sent)).toEqual([
        { procedure: "workflowSetting.set", key: "guard", value: "beta" },
      ])
    })
  })

  it("断られたら、その欄の下に理由を出して、選んだ区切りボタンと入力した文字を残す", async () => {
    renderMixed((): WorkflowSettingChange => ({
      kind: "failed",
      key: "verify",
      message: "架空の断りの理由",
    }))
    await stepList()

    fireEvent.click(segment("架空のベータ"))
    fireEvent.change(commandBox(), { target: { value: "断られる検証" } })
    fireEvent.click(bandButton("保存"))

    expect(await within(dialog()).findByText("架空の断りの理由")).toBeTruthy()
    expect(isChecked("架空のベータ")).toBe(true)
    expect(commandBox().value).toBe("断られる検証")
    expect(isSaveDisabled()).toBe(false)
  })

  it("「キャンセル」で今の値に戻り、「保存」がまた押せなくなる", async () => {
    renderMixed()
    await stepList()

    fireEvent.click(segment("架空のベータ"))
    fireEvent.change(commandBox(), { target: { value: "途中の検証" } })
    fireEvent.click(bandButton("キャンセル"))

    expect(isChecked("架空のアルファ")).toBe(true)
    expect(commandBox().value).toBe("架空の検証")
    expect(isSaveDisabled()).toBe(true)
  })

  it("コマンドの欄に常設の注は無い", async () => {
    renderMixed()
    await stepList()

    expect(faceText()).not.toContain("空では保存できない")
    expect(faceText()).not.toContain("無効にしたいとき")
  })

  it.each([[""], ["   "]])(
    "コマンドを %j にすると「保存」は押せず「キャンセル」は押せて、欄の下に打たない値を添えた断りが出る",
    async (text) => {
      renderMixed()
      await stepList()

      fireEvent.change(commandBox(), { target: { value: text } })

      expect(isSaveDisabled()).toBe(true)
      expect(bandButton("キャンセル").getAttribute("aria-disabled")).toBeNull()
      expect(faceText()).toContain("空では保存できない。無効にするときは「架空の打たない値」と書く")
    },
  )

  it("保存しているあいだは、区切りボタンを選べず、コマンドの欄に入力できない", async () => {
    renderMixed(() => new Promise<WorkflowSettingChange>(() => undefined))
    await stepList()

    fireEvent.change(commandBox(), { target: { value: "新しい検証" } })
    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(commandBox().getAttribute("aria-disabled")).toBe("true")
    })
    expect(segment("架空のベータ").getAttribute("aria-disabled")).toBe("true")
  })

  it("並びと選択を両方変えて保存すると、欄ごとに1回ずつ書く", async () => {
    const sent = renderMixed((): WorkflowSettingChange => ({
      kind: "view",
      view: mixedView({ steps: ["架空:甲"], guard: "beta", verify: "架空の検証" }),
    }))
    await stepList()

    fireEvent.click(menuItem("架空の乙", "並びから外す"))
    fireEvent.click(segment("架空のベータ"))
    expect(bandText()).toBe("● 設定を変えた未保存の変更 2件キャンセル保存")
    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(setCommands(sent)).toEqual([
        { procedure: "workflowSetting.set", key: "steps", value: JSON.stringify(["架空:甲"]) },
        { procedure: "workflowSetting.set", key: "guard", value: "beta" },
      ])
    })
  })
})
