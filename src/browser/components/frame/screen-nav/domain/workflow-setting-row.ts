// 設定のダイアログの「ワークフロー」の面の行・下書きの差分・保存の結果の判断。下書きと失敗は引数で受ける。

import { isDeepEqual } from "remeda"

import type {
  WorkflowSettingChange,
  WorkflowSettingChoiceField,
  WorkflowSettingCommandField,
  WorkflowSettingCondition,
  WorkflowSettingField,
  WorkflowSettingReadonlyField,
  WorkflowSettingSection,
  WorkflowSettingSectionHeading,
  WorkflowSettingStepsField,
  WorkflowSettingView,
} from "../../../../../shared/workflow-setting/workflow-setting.ts"
import { reorderSteps } from "./step-reorder.ts"
import {
  isWorkflowCommandSaveable,
  workflowSettingChoiceOptions,
  workflowSettingSteps,
  type WorkflowSettingChoiceOption,
  type WorkflowSettingOption,
} from "./workflow-setting-option.ts"

type ScreenNavWorkflowSettingNotice =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly text: string }

export type ScreenNavWorkflowSettingStep = {
  readonly value: string
  readonly label: string
  /** 日本語のフェーズの名前。候補に無い名前では `value`。 */
  readonly title: string
  readonly description: string
  /** 候補に無い名前（過去に入れたスキルが消えた）。消さずに残す。 */
  readonly known: boolean
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  /** 並びは1つ以上なので、最後の1つは外せない。 */
  readonly canRemove: boolean
  /** 今の値（保存前の並び）と位置が違う。下書きで足した行も含む。 */
  readonly moved: boolean
}

type ScreenNavWorkflowSettingMove = "top" | "up" | "down" | "bottom"

type ScreenNavWorkflowSettingRowBase = {
  readonly key: string
  readonly label: string
  readonly description: string
  /** ワークフローが値を断った・書けなかったときの理由。次に書けたときか、やめたときに消える。 */
  readonly notice: ScreenNavWorkflowSettingNotice
}

/** 欄が全部読み取り専用の設定のセクションは `values` で、名前と値の一覧で描く。 */
export type ScreenNavWorkflowSettingSection =
  | {
      readonly layout: "rows"
      readonly heading: WorkflowSettingSectionHeading
      readonly rows: readonly ScreenNavWorkflowSettingRow[]
    }
  | {
      readonly layout: "values"
      readonly heading: WorkflowSettingSectionHeading
      readonly rows: readonly ScreenNavWorkflowSettingReadonlyRow[]
    }

export type ScreenNavWorkflowSettingRow =
  | ScreenNavWorkflowSettingStepsRow
  | ScreenNavWorkflowSettingChoiceRow
  | ScreenNavWorkflowSettingCommandRow
  | ScreenNavWorkflowSettingReadonlyRow
  | ScreenNavWorkflowSettingFoldedRow

/** 使う条件を満たさない欄。操作を持たず、下書きか今の値を1行で見せる。下書きは畳んでも残り、保存で書く。 */
export type ScreenNavWorkflowSettingFoldedRow = ScreenNavWorkflowSettingRowBase & {
  readonly kind: "folded"
  /** 並びはフェーズの名前を「 → 」でつなぐ。 */
  readonly summary: string
  /** 「<条件の欄の名前>が「<選択肢の名前>」のときだけ使う」の1文。 */
  readonly condition: string
  /** 下書きが今の値と違う。 */
  readonly changed: boolean
}

/** 画面から書けない欄。操作も下書きも断りの理由も持たず、`current` は1行の文字列。 */
export type ScreenNavWorkflowSettingReadonlyRow = {
  readonly kind: "readonly"
  readonly key: string
  readonly label: string
  readonly description: string
  readonly current: string
}

export type ScreenNavWorkflowSettingChoiceRow = ScreenNavWorkflowSettingRowBase & {
  readonly kind: "choice"
  readonly options: readonly WorkflowSettingChoiceOption[]
  /** 下書き（無ければ今の値）が選択肢のどれにも一致しないときの、その値。 */
  readonly unknown?: string
  readonly onSelect: (value: string) => void
}

/** コマンドの下書きの見え方。`off` は打たない値と同じ（字を薄くする）、`empty` は空白だけで保存できない。 */
export type ScreenNavWorkflowCommandDraftState =
  | { readonly kind: "command" }
  | { readonly kind: "off" }
  | { readonly kind: "empty"; readonly hint: string }

export type ScreenNavWorkflowSettingCommandRow = ScreenNavWorkflowSettingRowBase & {
  readonly kind: "command"
  readonly text: string
  readonly draftState: ScreenNavWorkflowCommandDraftState
  readonly onChange: (text: string) => void
}

/** スキルの並びの欄。`steps`・`addable` は下書きの並びから作る。 */
export type ScreenNavWorkflowSettingStepsRow = ScreenNavWorkflowSettingRowBase & {
  readonly kind: "steps"
  readonly steps: readonly ScreenNavWorkflowSettingStep[]
  readonly addable: readonly WorkflowSettingOption[]
  /** 並びが2つ以上あり、つかんで動かせる。 */
  readonly reorderable: boolean
  readonly onMove: (index: number, to: ScreenNavWorkflowSettingMove) => void
  /** `to` は動かしたあとにその行が占める位置。 */
  readonly onReorder: (from: number, to: number) => void
  readonly onRemove: (index: number) => void
  readonly onAdd: (value: string) => void
}

/** 下書きが今の値と違うか。違うときの `text` は下の帯に「● 」を添えて出す1句。 */
export type ScreenNavWorkflowSettingDraftChange =
  | { readonly kind: "none" }
  | { readonly kind: "changed"; readonly text: string }

export type SetFailure =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly notices: readonly { readonly key: string; readonly message: string }[]
    }

export type FieldWrite = { readonly key: string; readonly value: string }

/** 並びなら値の並び、選択・コマンドなら文字列。 */
export type FieldValue = string | readonly string[]

/** 下書きを始めたあとに別の場所で値が変わっていた欄。`current` は読み直した今の値、`shown` はその見せ方。 */
export type ConflictField = {
  readonly key: string
  readonly current: FieldValue
  readonly shown: string
}

export type SaveOutcome =
  | { readonly kind: "saved" }
  | { readonly kind: "unsent" }
  | { readonly kind: "conflict"; readonly fields: readonly ConflictField[] }
  | Extract<WorkflowSettingChange, { kind: "failed" }>

export type StepsDrafts = ReadonlyMap<string, readonly string[]>
export type TextDrafts = ReadonlyMap<string, string>

export type DraftSetters = {
  readonly setSteps: (key: string, next: readonly string[]) => void
  readonly setText: (key: string, next: string) => void
}

export const UNREACHABLE_MESSAGE = "ワークフローの設定を読めなかった（サーバに届かない）。"
const SEND_FAILED_MESSAGE = "書けなかった（サーバに届かない）。"
const CONFLICT_MESSAGE = "別の場所で変わった"
const REORDERED_TEXT = "並びを変えた"
const SEVERAL_CHANGED_TEXT = "設定を変えた"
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

export function dirtyWorkflowFields(
  fields: readonly WorkflowSettingField[],
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): readonly WorkflowSettingField[] {
  return fields.filter((field) => isDirty(field, drafts, textDrafts))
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
 * 比べ方は `isDirty` と同じ（並びは中身、選択とコマンドは文字列の一致）。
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

function isDirty(
  field: WorkflowSettingField,
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): boolean {
  if (field.kind === "readonly") {
    return false
  }
  if (field.kind === "steps") {
    const draft = drafts.get(field.key)
    return draft !== undefined && !isDeepEqual(draft, field.current)
  }
  const draft = textDrafts.get(field.key)
  return draft !== undefined && draft !== field.current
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
    changed: isDirty(field, drafts, textDrafts),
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
