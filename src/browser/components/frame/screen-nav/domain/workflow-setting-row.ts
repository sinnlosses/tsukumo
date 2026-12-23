// 設定のダイアログの「ワークフロー」の面の行の組み立て。下書きと失敗は引数で受ける。

import type {
  WorkflowSettingChoiceField,
  WorkflowSettingCommandField,
  WorkflowSettingCondition,
  WorkflowSettingField,
  WorkflowSettingReadonlyField,
  WorkflowSettingSection,
  WorkflowSettingStepsField,
  WorkflowSettingView,
} from "../../../../../shared/workflow-setting/workflow-setting.ts"
import { reorderSteps } from "./step-reorder.ts"
import { isWorkflowFieldDirty } from "./workflow-setting-dirty.ts"
import {
  isWorkflowCommandSaveable,
  workflowSettingChoiceOptions,
  workflowSettingSteps,
} from "./workflow-setting-option.ts"
import type {
  DraftSetters,
  ScreenNavWorkflowCommandDraftState,
  ScreenNavWorkflowSettingChoiceRow,
  ScreenNavWorkflowSettingCommandRow,
  ScreenNavWorkflowSettingFoldedRow,
  ScreenNavWorkflowSettingMove,
  ScreenNavWorkflowSettingNotice,
  ScreenNavWorkflowSettingReadonlyRow,
  ScreenNavWorkflowSettingRow,
  ScreenNavWorkflowSettingSection,
  ScreenNavWorkflowSettingStepsRow,
  SetFailure,
  StepsDrafts,
  TextDrafts,
} from "./workflow-setting-row-type.ts"

export const UNREACHABLE_MESSAGE = "ワークフローの設定を読めなかった（サーバに届かない）。"
const EMPTY_COMMAND_HINT = "空では保存できない"
const UNKNOWN_VALUE_LABEL = "不明な値"

export function unknownValueLabel(value: string): string {
  return `${UNKNOWN_VALUE_LABEL}: ${value}`
}

export function workflowSettingSections(
  sections: readonly WorkflowSettingSection[],
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
  failure: SetFailure,
  setters: DraftSetters,
): readonly ScreenNavWorkflowSettingSection[] {
  const choices = new Map(
    sections
      .flatMap((section) => section.fields)
      .filter((field) => field.kind === "choice")
      .map((field) => [field.key, field] as const),
  )
  const choiceValues = new Map(
    Array.from(
      choices.values(),
      (field) => [field.key, textDrafts.get(field.key) ?? field.current] as const,
    ),
  )
  const rowOf = (field: WorkflowSettingField): ScreenNavWorkflowSettingRow => {
    const { when } = field
    if (when !== undefined && !isWorkflowFieldInUse(field, choiceValues)) {
      return foldedRow(field, conditionSentence(when, choices), drafts, textDrafts, failure)
    }
    return fieldRow(field, drafts, textDrafts, failure, setters)
  }
  return sections.map(({ heading, fields }): ScreenNavWorkflowSettingSection => {
    if (fields.every((field) => field.kind === "readonly")) {
      return { layout: "values", heading, rows: fields.map(readonlyRow) }
    }
    return { layout: "rows", heading, rows: fields.map(rowOf) }
  })
}

export function workflowUnavailableMessage(
  view: Extract<WorkflowSettingView, { kind: "unavailable" }>,
): string {
  switch (view.reason) {
    case "tw-missing":
      return `tw コマンドが見つからない（${view.detail}）。ワークフローを取り込むかリンクで入れると、ここでスキルの並びを選べる。`
    case "timeout":
      return "tw が時間内に返らなかった。面を開き直すと読み直す。"
    case "schema-failed":
      return `tw config --schema が失敗した（${view.detail}）。`
    case "schema-outdated":
      return "tw が並び（schema 2）の設定コマンドを返さない古い版。取り込んだワークフローかリンクで入れたワークフローを新しくする。"
    case "schema-newer":
      return "tw の設定コマンドが tsukumo の読める版（schema 2）より新しい。tsukumo を新しくする。"
    case "schema-unreadable":
      return "tw config --schema の出力を読めなかった。"
    case "config-missing":
      return "このリポジトリに .tw/config.toml が無い。"
    case "config-unreadable":
      return `.tw/config.toml を読めない: ${view.detail}`
  }
}

/** 条件の欄が選択の欄に無ければ、使う側に倒す。 */
function isWorkflowFieldInUse(
  field: WorkflowSettingField,
  choiceValues: ReadonlyMap<string, string>,
): boolean {
  if (field.when === undefined) {
    return true
  }
  const value = choiceValues.get(field.when.key)
  return value === undefined || field.when.values.includes(value)
}

function conditionSentence(
  when: WorkflowSettingCondition,
  choices: ReadonlyMap<string, WorkflowSettingChoiceField>,
): string {
  const choice = choices.get(when.key)
  const values = when.values.map(
    (value) => choice?.values.find((option) => option.value === value)?.label ?? value,
  )
  return `${choice?.label ?? when.key}が「${values.join("・")}」のときだけ使う`
}

function foldedRow(
  field: WorkflowSettingField,
  condition: string,
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
  failure: SetFailure,
): ScreenNavWorkflowSettingFoldedRow {
  return {
    kind: "folded",
    key: field.key,
    label: field.label,
    description: field.description,
    notice: noticeOf(field, failure),
    summary: foldedSummary(field, drafts, textDrafts),
    condition,
    changed: isWorkflowFieldDirty(field, drafts, textDrafts),
  }
}

function foldedSummary(
  field: WorkflowSettingField,
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): string {
  switch (field.kind) {
    case "steps": {
      const { items } = workflowSettingSteps({
        ...field,
        current: drafts.get(field.key) ?? field.current,
      })
      return items.map((item) => item.title).join(" → ")
    }
    case "choice": {
      const draft = textDrafts.get(field.key) ?? field.current
      return (
        workflowSettingChoiceOptions(field, draft).find((option) => option.selected)?.label ??
        unknownValueLabel(draft)
      )
    }
    case "command":
      return textDrafts.get(field.key) ?? field.current
    case "readonly":
      return field.current
  }
}

function fieldRow(
  field: WorkflowSettingField,
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
  failure: SetFailure,
  setters: DraftSetters,
): ScreenNavWorkflowSettingRow {
  if (field.kind === "readonly") {
    return readonlyRow(field)
  }
  const notice = noticeOf(field, failure)
  switch (field.kind) {
    case "steps":
      return stepsRow(field, drafts.get(field.key) ?? field.current, notice, (next) => {
        setters.setSteps(field.key, next)
      })
    case "choice":
      return choiceRow(field, textDrafts.get(field.key) ?? field.current, notice, (next) => {
        setters.setText(field.key, next)
      })
    case "command":
      return commandRow(field, textDrafts.get(field.key) ?? field.current, notice, (next) => {
        setters.setText(field.key, next)
      })
  }
}

function noticeOf(
  field: WorkflowSettingField,
  failure: SetFailure,
): ScreenNavWorkflowSettingNotice {
  if (failure.kind === "none") {
    return { kind: "none" }
  }
  const notice = failure.notices.find((candidate) => candidate.key === field.key)
  return notice === undefined ? { kind: "none" } : { kind: "shown", text: notice.message }
}

function readonlyRow(field: WorkflowSettingReadonlyField): ScreenNavWorkflowSettingReadonlyRow {
  return {
    kind: "readonly",
    key: field.key,
    label: field.label,
    description: field.description,
    current: field.current,
  }
}

function choiceRow(
  field: WorkflowSettingChoiceField,
  draft: string,
  notice: ScreenNavWorkflowSettingNotice,
  setDraft: (next: string) => void,
): ScreenNavWorkflowSettingChoiceRow {
  const options = workflowSettingChoiceOptions(field, draft)
  return {
    kind: "choice",
    key: field.key,
    label: field.label,
    description: field.description,
    notice,
    options,
    ...(options.some((option) => option.selected) ? {} : { unknown: draft }),
    onSelect: setDraft,
  }
}

function commandRow(
  field: WorkflowSettingCommandField,
  draft: string,
  notice: ScreenNavWorkflowSettingNotice,
  setDraft: (next: string) => void,
): ScreenNavWorkflowSettingCommandRow {
  return {
    kind: "command",
    key: field.key,
    label: field.label,
    description: field.description,
    notice,
    text: draft,
    draftState: commandDraftStateOf(field, draft),
    onChange: setDraft,
  }
}

function commandDraftStateOf(
  field: WorkflowSettingCommandField,
  text: string,
): ScreenNavWorkflowCommandDraftState {
  if (!isWorkflowCommandSaveable(text)) {
    return {
      kind: "empty",
      hint:
        field.off === undefined
          ? EMPTY_COMMAND_HINT
          : `${EMPTY_COMMAND_HINT}。無効にするときは「${field.off}」と書く`,
    }
  }
  return text.trim() === field.off ? { kind: "off" } : { kind: "command" }
}

function stepsRow(
  field: WorkflowSettingStepsField,
  draft: readonly string[],
  notice: ScreenNavWorkflowSettingNotice,
  setDraft: (next: readonly string[]) => void,
): ScreenNavWorkflowSettingStepsRow {
  const { items, addable } = workflowSettingSteps({ ...field, current: draft })
  const reorder = (from: number, to: number): void => {
    const next = reorderSteps(draft, from, to)
    if (next !== draft) {
      setDraft(next)
    }
  }
  return {
    kind: "steps",
    key: field.key,
    label: field.label,
    description: field.description,
    notice,
    steps: items.map((item, index) => ({
      ...item,
      canMoveUp: index > 0,
      canMoveDown: index < items.length - 1,
      canRemove: items.length > 1,
      moved: field.current.indexOf(item.value) !== index,
    })),
    addable,
    reorderable: draft.length > 1,
    onMove: (index, to) => {
      reorder(index, moveTarget(index, to, draft.length))
    },
    onReorder: reorder,
    onRemove: (index) => {
      if (draft.length > 1) {
        setDraft(draft.filter((_value, position) => position !== index))
      }
    },
    onAdd: (value) => {
      if (!draft.includes(value)) {
        setDraft([...draft, value])
      }
    },
  }
}

function moveTarget(index: number, to: ScreenNavWorkflowSettingMove, length: number): number {
  switch (to) {
    case "top":
      return 0
    case "up":
      return index - 1
    case "down":
      return index + 1
    case "bottom":
      return length - 1
  }
}
