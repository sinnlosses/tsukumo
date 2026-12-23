// 設定のダイアログの「ワークフロー」の面の行・下書き・保存の結果の型。

import type {
  WorkflowSettingChange,
  WorkflowSettingSectionHeading,
} from "../../../../../shared/workflow-setting/workflow-setting.ts"
import type {
  WorkflowSettingChoiceOption,
  WorkflowSettingOption,
} from "./workflow-setting-option.ts"

export type ScreenNavWorkflowSettingNotice =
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

export type ScreenNavWorkflowSettingMove = "top" | "up" | "down" | "bottom"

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
