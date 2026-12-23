import { describe, expect, it } from "vitest"

import {
  conflictingWorkflowFields,
  failureAfterSave,
  workflowDraftChange,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/workflow-setting-save.ts"
import type {
  WorkflowSettingChoiceField,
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

describe("conflictingWorkflowFields", () => {
  const writes = [
    { key: steps.key, value: "[]" },
    { key: choice.key, value: "甲" },
  ]

  it("書く欄で、下書きを始めた時点と読み直した今の値が違う欄だけを返す", () => {
    const baselines = new Map<string, string | readonly string[]>([
      [steps.key, ["乙", "甲", "丙"]],
      [choice.key, choice.current],
    ])
    expect(conflictingWorkflowFields([steps, choice], baselines, writes)).toEqual([
      {
        key: steps.key,
        current: ["甲", "乙", "丙"],
        shown: "甲のフェーズ → 乙のフェーズ → 丙のフェーズ",
      },
    ])
  })

  it("基準の無い欄と書かない欄は見ない", () => {
    const baselines = new Map<string, string | readonly string[]>([[steps.key, ["丙"]]])
    expect(
      conflictingWorkflowFields([steps, choice], baselines, [{ key: choice.key, value: "甲" }]),
    ).toEqual([])
  })

  it("同じなら空", () => {
    const baselines = new Map<string, string | readonly string[]>([[steps.key, steps.current]])
    expect(conflictingWorkflowFields([steps], baselines, writes)).toEqual([])
  })
})

describe("failureAfterSave", () => {
  const writes = [{ key: "架空の並び", value: "[]" }]

  it("断られたら、断られた欄に理由を付ける", () => {
    expect(
      failureAfterSave({ kind: "failed", key: "架空の選択", message: "架空の理由" }, writes),
    ).toEqual({
      kind: "shown",
      notices: [{ key: "架空の選択", message: "架空の理由" }],
    })
  })

  it("届かなかったら、最初に書く欄に届かなかった知らせを付ける", () => {
    expect(failureAfterSave({ kind: "unsent" }, writes)).toMatchObject({
      kind: "shown",
      notices: [{ key: "架空の並び" }],
    })
  })

  it("別の場所で変わっていたら、変わった欄ごとに今の値を添えた知らせを付ける", () => {
    expect(
      failureAfterSave(
        {
          kind: "conflict",
          fields: [
            { key: "架空の並び", current: ["乙"], shown: "乙のフェーズ" },
            { key: "架空のコマンド", current: "新", shown: "新" },
          ],
        },
        writes,
      ),
    ).toEqual({
      kind: "shown",
      notices: [
        { key: "架空の並び", message: "別の場所で変わった（今は 乙のフェーズ）" },
        { key: "架空のコマンド", message: "別の場所で変わった（今は 新）" },
      ],
    })
  })

  it("書けたら知らせを消す", () => {
    expect(failureAfterSave({ kind: "saved" }, writes)).toEqual({ kind: "none" })
  })
})
