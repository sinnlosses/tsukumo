// 設定のダイアログの「ワークフロー」の面の下書きの差分と、保存の書き込み・衝突・失敗の判断。下書きは引数で受ける。

import { isDeepEqual } from "remeda"

import type {
  WorkflowSettingChoiceField,
  WorkflowSettingCommandField,
  WorkflowSettingField,
  WorkflowSettingStepsField,
} from "../../../../../shared/workflow-setting/workflow-setting.ts"
import { isWorkflowFieldDirty } from "./workflow-setting-dirty.ts"
import { isWorkflowCommandSaveable } from "./workflow-setting-option.ts"
import type {
  ConflictField,
  FieldValue,
  FieldWrite,
  SaveOutcome,
  ScreenNavWorkflowSettingDraftChange,
  SetFailure,
  StepsDrafts,
  TextDrafts,
} from "./workflow-setting-row-type.ts"

const SEND_FAILED_MESSAGE = "書けなかった（サーバに届かない）。"
const CONFLICT_MESSAGE = "別の場所で変わった"
const REORDERED_TEXT = "並びを変えた"
const SEVERAL_CHANGED_TEXT = "設定を変えた"

export function dirtyWorkflowFields(
  fields: readonly WorkflowSettingField[],
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): readonly WorkflowSettingField[] {
  return fields.filter((field) => isWorkflowFieldDirty(field, drafts, textDrafts))
}

/** 下書きのある欄ごとの書き込み。並びは全体を JSON にした文字列、選択とコマンドは下書きそのまま。 */
export function workflowFieldWrites(
  dirtyFields: readonly WorkflowSettingField[],
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): readonly FieldWrite[] {
  return dirtyFields.flatMap((field): FieldWrite[] => {
    if (field.kind === "steps") {
      const draft = drafts.get(field.key)
      return draft === undefined ? [] : [{ key: field.key, value: JSON.stringify(draft) }]
    }
    const draft = textDrafts.get(field.key)
    return draft === undefined ? [] : [{ key: field.key, value: draft }]
  })
}

/** 空のコマンドが下書きにあるあいだは保存できない。 */
export function canSaveWorkflowDrafts(
  dirtyFields: readonly WorkflowSettingField[],
  textDrafts: TextDrafts,
): boolean {
  return dirtyFields.every(
    (field) =>
      field.kind !== "command" ||
      isWorkflowCommandSaveable(textDrafts.get(field.key) ?? field.current),
  )
}

/**
 * 書く欄のうち、下書きを始めた時点の値（`baselines`）と読み直した今の値（`fields`）が違う欄。
 * 比べ方は `isWorkflowFieldDirty` と同じ（並びは中身、選択とコマンドは文字列の一致）。
 */
export function conflictingWorkflowFields(
  fields: readonly WorkflowSettingField[],
  baselines: ReadonlyMap<string, FieldValue>,
  writes: readonly FieldWrite[],
): readonly ConflictField[] {
  return writes.flatMap(({ key }): ConflictField[] => {
    const field = fields.find((candidate) => candidate.key === key)
    const baseline = baselines.get(key)
    if (field === undefined || field.kind === "readonly" || baseline === undefined) {
      return []
    }
    if (isDeepEqual(field.current, baseline)) {
      return []
    }
    return [{ key, current: field.current, shown: shownValue(field) }]
  })
}

/** 断られた欄・届かなかった最初の欄・別の場所で変わっていた欄に知らせを付ける。書けたときは知らせを消す。 */
export function failureAfterSave(outcome: SaveOutcome, writes: readonly FieldWrite[]): SetFailure {
  if (outcome.kind === "failed") {
    return { kind: "shown", notices: [{ key: outcome.key, message: outcome.message }] }
  }
  if (outcome.kind === "conflict") {
    return {
      kind: "shown",
      notices: outcome.fields.map(({ key, shown }) => ({
        key,
        message: `${CONFLICT_MESSAGE}（今は ${shown}）`,
      })),
    }
  }
  const key = writes[0]?.key
  if (outcome.kind === "unsent" && key !== undefined) {
    return { kind: "shown", notices: [{ key, message: SEND_FAILED_MESSAGE }] }
  }
  return { kind: "none" }
}

/**
 * 下書きのある欄が1つで、並びなら今の値から1つだけ外して順はそのままのとき「<名前>を外した」、
 * 選択・コマンドなら「<欄の名前>を変えた」。並びだけの複数は「並びを変えた」、並び以外を含む複数は「設定を変えた」。
 */
export function workflowDraftChange(
  dirtyFields: readonly WorkflowSettingField[],
  drafts: StepsDrafts,
): ScreenNavWorkflowSettingDraftChange {
  const [field, ...others] = dirtyFields
  if (field === undefined) {
    return { kind: "none" }
  }
  if (others.length > 0) {
    const onlySteps = dirtyFields.every((dirty) => dirty.kind === "steps")
    return { kind: "changed", text: onlySteps ? REORDERED_TEXT : SEVERAL_CHANGED_TEXT }
  }
  if (field.kind !== "steps") {
    return { kind: "changed", text: `${field.label}を変えた` }
  }
  const draft = drafts.get(field.key) ?? field.current
  const removedValue = field.current.find((value) => !draft.includes(value))
  const onlyRemoved =
    draft.length === field.current.length - 1 &&
    isDeepEqual(
      field.current.filter((value) => draft.includes(value)),
      draft,
    )
  if (!onlyRemoved || removedValue === undefined) {
    return { kind: "changed", text: REORDERED_TEXT }
  }
  const title = field.values.find((choice) => choice.value === removedValue)?.title ?? removedValue
  return { kind: "changed", text: `${title}を外した` }
}

function shownValue(
  field: WorkflowSettingStepsField | WorkflowSettingChoiceField | WorkflowSettingCommandField,
): string {
  switch (field.kind) {
    case "steps":
      return field.current
        .map((value) => field.values.find((option) => option.value === value)?.title ?? value)
        .join(" → ")
    case "choice":
      return field.values.find((option) => option.value === field.current)?.label ?? field.current
    case "command":
      return field.current
  }
}
