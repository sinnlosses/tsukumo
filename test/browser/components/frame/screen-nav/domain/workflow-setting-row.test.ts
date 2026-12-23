import { describe, expect, it } from "vitest"

import { workflowSettingSections } from "../../../../../../src/browser/components/frame/screen-nav/domain/workflow-setting-row.ts"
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
