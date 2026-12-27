// 依頼の手順とバックグラウンドタスクを、一覧に出す形と1行の要約へ畳む。

import type {
  BackgroundTask,
  BackgroundTaskKind,
} from "../../../shared/session-driver/background-task.ts"
import { summarizeToolInput } from "../../../shared/session-driver/tool-summary.ts"
import { MAX_TOOL_TEXT_LENGTH } from "../../../shared/session/session-record.ts"
import { toolDuration } from "../../../shared/session/tool-record.ts"
import { PHASE_SPAN_NAMES, phasePosition } from "../../../shared/session/work-plan-phase-number.ts"
import type { WorkPhase } from "../../../shared/session/work-plan.ts"
import { clipText, type ClippedText } from "../../../shared/utils/clip-text.ts"
import { formatElapsed } from "../../../shared/utils/elapsed-time.ts"
import type { TurnStep, TurnStepStatus } from "../../domain/turn-step.ts"

export type CurrentWorkStep = {
  readonly key: string
  readonly label: string
  readonly nested: boolean
  readonly status: TurnStepStatus
  readonly failure: CurrentWorkStepFailure
}

type CurrentWorkStepFailure =
  | { readonly kind: "none" }
  | { readonly kind: "failed"; readonly outputText: string; readonly inputText: string }

/** 実行中の印を回すか。回る印が動くのは1画面に1か所だけにするため、置く側が決める。 */
export type RunningMark = "spin" | "still"

/**
 * 手順を始まったときのフェーズで区切った1まとまり。
 * 小見出しは群の名のタグと「2/4 フェーズの名前」で、ワークプランより前・全部のフェーズを終えたあとの手順は小見出しを持たない。
 * `spanName` は群の名「前」「本」「後」（範囲が無い・番号を持たないフェーズでは空）、`label` は群の名を除いた見出し、
 * `phaseIndexes` は小見出しのフェーズの平らにした並びでの位置（{@link WorkPhase} の `indexes`）。
 */
export type CurrentWorkStepGroup = {
  readonly key: string
  readonly heading:
    | { readonly kind: "none" }
    | {
        readonly kind: "phase"
        readonly spanName: string
        readonly label: string
        readonly phaseIndexes: readonly number[]
      }
  readonly steps: readonly CurrentWorkStep[]
}

const BACKGROUND_TASK_KIND_LABEL = {
  shell: "シェル",
  agent: "サブエージェント",
  workflow: "ワークフロースクリプト",
  other: "その他",
} satisfies Record<BackgroundTaskKind, string>

/**
 * 並びの隣どうしでフェーズが同じ手順を1まとまりにし、群も群の中の手順も新しい順で返す。
 * フェーズを戻るワークプランの変更があっても、まとまりは並びの順で切る。
 * `cwd` は会話の作業ディレクトリで、手順の対象のパスの基準。
 */
export function currentWorkStepGroups(
  steps: readonly TurnStep[],
  cwd?: string,
): readonly CurrentWorkStepGroup[] {
  const headings = steps.map((step) => stepGroupHeading(step.phase))
  const starts = headings.flatMap((heading, index) =>
    index === 0 || !sameHeading(headings[index - 1] ?? heading, heading) ? [index] : [],
  )
  return starts
    .flatMap((start, position) => {
      const first = steps[start]
      const heading = headings[start]
      return first === undefined || heading === undefined
        ? []
        : [
            {
              key: first.toolUseId,
              heading,
              steps: steps
                .slice(start, starts[position + 1] ?? steps.length)
                .map((step) => toStepView(step, cwd))
                .toReversed(),
            },
          ]
    })
    .toReversed()
}

/**
 * 手順1件の見出し。終わっていて所要時間が測れれば（{@link toolDuration}）末尾に添える。
 * 復元した手順は測れないので添えない。
 */
export function currentWorkStepLabel(step: TurnStep, cwd?: string): string {
  const summary = summarizeToolInput(step.name, step.input, "drop", cwd)
  const base = summary === "" ? step.name : `${step.name}: ${summary}`
  const duration = toolDuration(step)
  return duration.kind === "known"
    ? `${base}（${formatElapsed(Math.round(duration.milliseconds / 1000))}）`
    : base
}

/**
 * バックグラウンドタスクの要約。いちばん新しく始まったもの（並びの末尾）の説明を出し、2件以上あれば「ほか n 件」を添える。
 * 説明が無ければ種類の語で代える。
 */
export function backgroundSummaryLabel(tasks: readonly BackgroundTask[]): string | undefined {
  const newest = tasks.at(-1)
  if (newest === undefined) {
    return undefined
  }
  const label = backgroundTaskLabel(newest)
  return tasks.length > 1 ? `${label} ほか ${String(tasks.length - 1)} 件` : label
}

type CurrentWorkBackgroundTask = {
  readonly key: string
  /** 種類の語（「シェル」「サブエージェント」「ワークフロースクリプト」「その他」）。 */
  readonly kindLabel: string
  /** claude が添えた説明。無ければ空（行には種類の語だけが出る）。 */
  readonly description: string
}

/** 一覧の「バックグラウンドタスク」の区画。状態の語に関わらず、動いているものがあれば出す。 */
export type CurrentWorkBackgroundList =
  | { readonly kind: "none" }
  | {
      readonly kind: "tasks"
      readonly headingLabel: string
      readonly tasks: readonly CurrentWorkBackgroundTask[]
    }

export function toBackgroundListView(tasks: readonly BackgroundTask[]): CurrentWorkBackgroundList {
  if (tasks.length === 0) {
    return { kind: "none" }
  }
  return {
    kind: "tasks",
    headingLabel: `バックグラウンドタスク（${String(tasks.length)} 件）`,
    tasks: tasks.map((task) => ({
      key: task.taskId,
      kindLabel: BACKGROUND_TASK_KIND_LABEL[task.kind],
      description: task.description,
    })),
  }
}

/** 画面に出す長さで切り、落とした文字数を添える。 */
export function truncateForDisplay(text: string): string {
  return clippedTextLabel(clipText(text, MAX_TOOL_TEXT_LENGTH))
}

function backgroundTaskLabel(task: BackgroundTask): string {
  return task.description === "" ? BACKGROUND_TASK_KIND_LABEL[task.kind] : task.description
}

function stepGroupHeading(phase: WorkPhase): CurrentWorkStepGroup["heading"] {
  if (phase.kind !== "phase") {
    return { kind: "none" }
  }
  const number = phasePosition(phase)
  return number.kind === "numbered"
    ? {
        kind: "phase",
        spanName: PHASE_SPAN_NAMES[number.span],
        label: `${number.text} ${phase.name}`,
        phaseIndexes: phase.indexes,
      }
    : { kind: "phase", spanName: "", label: phase.name, phaseIndexes: phase.indexes }
}

function sameHeading(
  a: CurrentWorkStepGroup["heading"],
  b: CurrentWorkStepGroup["heading"],
): boolean {
  return a.kind === "phase" && b.kind === "phase"
    ? a.spanName === b.spanName && a.label === b.label
    : a.kind === b.kind
}

function toStepView(step: TurnStep, cwd?: string): CurrentWorkStep {
  return {
    key: step.toolUseId,
    label: currentWorkStepLabel(step, cwd),
    nested: step.nested,
    status: step.status,
    failure:
      step.status.kind === "failed"
        ? {
            kind: "failed",
            outputText: clippedTextLabel(step.status.output),
            inputText: truncateForDisplay(stringifyToolInput(step.input)),
          }
        : { kind: "none" },
  }
}

function stringifyToolInput(input: unknown): string {
  if (input === undefined) {
    return ""
  }

  const json = JSON.stringify(input, undefined, 2)
  return json ?? String(input)
}

/** 切った先頭に、落とした文字数だけを添える。 */
function clippedTextLabel(clipped: ClippedText): string {
  if (clipped.omittedLength === 0) {
    return clipped.head
  }

  return `${clipped.head}\n…（以下 ${String(clipped.omittedLength)} 文字を省略）`
}
