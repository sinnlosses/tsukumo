import { describe, expect, it } from "vitest"

import {
  failureAfterSave,
  workflowDraftChange,
  workflowSettingRows,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/workflow-setting-row.ts"
import type {
  WorkflowSettingChoiceField,
  WorkflowSettingCommandField,
  WorkflowSettingStepsField,
} from "../../../../../../src/shared/workflow-setting/workflow-setting.ts"

const steps: WorkflowSettingStepsField = {
  kind: "steps",
  key: "架空の並び",
  label: "並び",
  description: "",
  values: [
    { value: "甲", label: "架空の甲", title: "甲のフェーズ", description: "" },
    { value: "乙", label: "架空の乙", title: "乙のフェーズ", description: "" },
    { value: "丙", label: "架空の丙", title: "丙のフェーズ", description: "" },
  ],
  current: ["甲", "乙", "丙"],
}

const choice: WorkflowSettingChoiceField = {
  kind: "choice",
  key: "架空の選択",
  label: "選択",
  description: "",
  values: [{ value: "甲", label: "架空の甲", description: "" }],
  current: "甲",
}

describe("workflowDraftChange", () => {
  it("下書きが無ければ none", () => {
    expect(workflowDraftChange([], new Map())).toEqual({ kind: "none" })
  })

  it("並びから1つだけ外して順がそのままなら、そのフェーズの名前で「を外した」", () => {
    const drafts = new Map([[steps.key, ["甲", "丙"]]])
    expect(workflowDraftChange([steps], drafts)).toEqual({
      kind: "changed",
      text: "乙のフェーズを外した",
    })
  })

  it("入れ替えは「並びを変えた」", () => {
    const drafts = new Map([[steps.key, ["乙", "甲", "丙"]]])
    expect(workflowDraftChange([steps], drafts)).toEqual({ kind: "changed", text: "並びを変えた" })
  })

  it("選択の1欄だけなら欄の名前で「を変えた」", () => {
    expect(workflowDraftChange([choice], new Map())).toEqual({
      kind: "changed",
      text: "選択を変えた",
    })
  })

  it("並び以外を含む複数は「設定を変えた」", () => {
    expect(workflowDraftChange([steps, choice], new Map())).toEqual({
      kind: "changed",
      text: "設定を変えた",
    })
  })
})

describe("workflowSettingRows のコマンドの行の draftState", () => {
  const command: WorkflowSettingCommandField = {
    kind: "command",
    key: "架空のコマンド",
    label: "コマンド",
    description: "",
    current: "架空の検証",
    off: "架空の打たない値",
  }

  function draftStateOf(field: WorkflowSettingCommandField, draft: string): unknown {
    const [row] = workflowSettingRows(
      [field],
      new Map(),
      new Map([[field.key, draft]]),
      { kind: "none" },
      { setSteps: () => undefined, setText: () => undefined },
    )
    return row?.kind === "command" ? row.draftState : row
  }

  it("打つコマンドは command", () => {
    expect(draftStateOf(command, "架空の検証")).toEqual({ kind: "command" })
  })

  it("前後の空白を除いて打たない値と同じなら off", () => {
    expect(draftStateOf(command, " 架空の打たない値 ")).toEqual({ kind: "off" })
  })

  it("空白だけなら empty で、打たない値の書き方を添える", () => {
    expect(draftStateOf(command, "   ")).toEqual({
      kind: "empty",
      hint: "空では保存できない。無効にするときは「架空の打たない値」と書く",
    })
  })

  it("打たない値の無い欄の空は、書き方を添えない empty", () => {
    const { off: _off, ...withoutOff } = command
    expect(draftStateOf(withoutOff, "")).toEqual({ kind: "empty", hint: "空では保存できない" })
  })
})

describe("failureAfterSave", () => {
  const writes = [{ key: "架空の並び", value: "[]" }]

  it("断られたら、断られた欄に理由を付ける", () => {
    expect(
      failureAfterSave({ kind: "failed", key: "架空の選択", message: "架空の理由" }, writes),
    ).toEqual({ kind: "shown", key: "架空の選択", message: "架空の理由" })
  })

  it("届かなかったら、最初に書く欄に届かなかった知らせを付ける", () => {
    expect(failureAfterSave({ kind: "unsent" }, writes)).toMatchObject({
      kind: "shown",
      key: "架空の並び",
    })
  })

  it("書けたら知らせを消す", () => {
    expect(failureAfterSave({ kind: "saved" }, writes)).toEqual({ kind: "none" })
  })
})
