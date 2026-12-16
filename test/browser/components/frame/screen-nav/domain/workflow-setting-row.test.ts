import { describe, expect, it } from "vitest"

import {
  conflictingWorkflowFields,
  failureAfterSave,
  workflowDraftChange,
  workflowSettingSections,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/workflow-setting-row.ts"
import type {
  WorkflowSettingChoiceField,
  WorkflowSettingCommandField,
  WorkflowSettingReadonlyField,
  WorkflowSettingSection,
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

describe("workflowSettingSections のコマンドの行の draftState", () => {
  const command: WorkflowSettingCommandField = {
    kind: "command",
    key: "架空のコマンド",
    label: "コマンド",
    description: "",
    current: "架空の検証",
    off: "架空の打たない値",
  }

  function draftStateOf(field: WorkflowSettingCommandField, draft: string): unknown {
    const [section] = workflowSettingSections(
      [{ heading: { kind: "none" }, fields: [field] }],
      new Map(),
      new Map([[field.key, draft]]),
      { kind: "none" },
      { setSteps: () => undefined, setText: () => undefined },
    )
    const row = section?.rows[0]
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

describe("workflowSettingSections の使う条件", () => {
  const flow: WorkflowSettingChoiceField = {
    kind: "choice",
    key: "架空の流れ",
    label: "流れ",
    description: "",
    values: [
      { value: "script", label: "スクリプト", description: "" },
      { value: "pstack", label: "別の流れ", description: "" },
      { value: "other", label: "ほかの流れ", description: "" },
    ],
    current: "pstack",
  }
  const conditioned: WorkflowSettingStepsField = {
    ...steps,
    when: { key: flow.key, values: ["script"] },
  }

  function sectionsOf(
    sections: readonly WorkflowSettingSection[],
    textDrafts: ReadonlyMap<string, string> = new Map(),
    drafts: ReadonlyMap<string, readonly string[]> = new Map(),
  ): ReturnType<typeof workflowSettingSections> {
    return workflowSettingSections(
      sections,
      drafts,
      textDrafts,
      { kind: "none" },
      {
        setSteps: () => undefined,
        setText: () => undefined,
      },
    )
  }

  function stepsRowOf(
    sections: readonly WorkflowSettingSection[],
    textDrafts?: ReadonlyMap<string, string>,
    drafts?: ReadonlyMap<string, readonly string[]>,
  ): unknown {
    return sectionsOf(sections, textDrafts, drafts)
      .flatMap((section) => section.rows)
      .find((row) => row.key === steps.key)
  }

  const section = (
    ...fields: WorkflowSettingSection["fields"]
  ): readonly WorkflowSettingSection[] => [{ heading: { kind: "none" }, fields }]

  it.each([
    { name: "使う条件が無ければ開く", sections: section(flow, steps), draft: [], kind: "steps" },
    {
      name: "条件の欄の今の値が合えば開く",
      sections: section({ ...flow, current: "script" }, conditioned),
      draft: [],
      kind: "steps",
    },
    {
      name: "条件の欄の今の値が合わなければ畳む",
      sections: section(flow, conditioned),
      draft: [],
      kind: "folded",
    },
    {
      name: "下書きが今の値より先に効く（下書きで合う）",
      sections: section(flow, conditioned),
      draft: [[flow.key, "script"]],
      kind: "steps",
    },
    {
      name: "下書きが今の値より先に効く（下書きで外れる）",
      sections: section({ ...flow, current: "script" }, conditioned),
      draft: [[flow.key, "pstack"]],
      kind: "folded",
    },
    {
      name: "条件の欄が無ければ使う側に倒して開く",
      sections: section(conditioned),
      draft: [],
      kind: "steps",
    },
    {
      name: "条件の欄が別の設定のセクションにあっても引く",
      sections: [...section(flow), ...section(conditioned)],
      draft: [],
      kind: "folded",
    },
  ] satisfies readonly {
    name: string
    sections: readonly WorkflowSettingSection[]
    draft: readonly (readonly [string, string])[]
    kind: string
  }[])("$name", ({ sections, draft, kind }) => {
    expect(stepsRowOf(sections, new Map(draft))).toMatchObject({ kind })
  })

  it("畳んだ並びは、フェーズの名前を「 → 」でつないだ1行と、条件の欄と選択肢の名前で書いた使う条件を持つ", () => {
    expect(stepsRowOf(section(flow, conditioned))).toMatchObject({
      kind: "folded",
      summary: "甲のフェーズ → 乙のフェーズ → 丙のフェーズ",
      condition: "流れが「スクリプト」のときだけ使う",
      changed: false,
    })
  })

  it("使う値が2つ以上なら、選択肢の名前を・でつなぐ", () => {
    const either = { ...steps, when: { key: flow.key, values: ["script", "pstack"] } }
    expect(stepsRowOf(section({ ...flow, current: "other" }, either))).toMatchObject({
      condition: "流れが「スクリプト・別の流れ」のときだけ使う",
    })
  })

  it("畳んだ並びに下書きがあれば、1行は下書きの並びで、変えた印が付く", () => {
    const drafts = new Map([[steps.key, ["丙", "甲"]]])
    expect(stepsRowOf(section(flow, conditioned), new Map(), drafts)).toMatchObject({
      kind: "folded",
      summary: "丙のフェーズ → 甲のフェーズ",
      changed: true,
    })
  })

  it("欄が全部読み取り専用の設定のセクションは使う条件を見ずに一覧にする", () => {
    const fixed: WorkflowSettingReadonlyField = {
      kind: "readonly",
      key: "架空の固定",
      label: "固定",
      description: "",
      current: "値",
      when: { key: flow.key, values: ["script"] },
    }
    const [, values] = sectionsOf([...section(flow), ...section(fixed)])
    expect(values).toMatchObject({ layout: "values", rows: [{ kind: "readonly", key: fixed.key }] })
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
