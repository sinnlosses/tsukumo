// 進み具合のプログレスバーの「手順」で開く依頼の手順の一覧が、どのやり取りで開いているか。
// 帯の外（失敗の表示）からも、失敗した手順を指して開けるよう、store に持つ。

import { isDeepEqual } from "remeda"
import { create } from "zustand"

import type { TaskId } from "../../../../../shared/session-driver/task-id.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"

/** 「ほか n 件」を開いた群を覚える単位。`main` は工程表で、群の鍵は行の鍵。レーンの図は実行ごと。 */
export type DiagramScope =
  | { readonly kind: "main" }
  | { readonly kind: "lane"; readonly run: TaskId }

/** 「ほか n 件」を開いた群。群の鍵はレーンをまたいで重なるので、図の単位と組で持つ。 */
export type UnfoldedWorkflowColumn = { readonly scope: DiagramScope; readonly column: string }

export const MAIN_DIAGRAM_SCOPE = { kind: "main" } as const satisfies DiagramScope

/** その図で「ほか n 件」を開いた群の鍵。 */
export function unfoldedColumnsOf(
  unfolded: readonly UnfoldedWorkflowColumn[],
  scope: DiagramScope,
): readonly string[] {
  return unfolded.flatMap((entry) => (isDeepEqual(entry.scope, scope) ? [entry.column] : []))
}

/**
 * 開いた一覧をどこへ連れていくか。`top` は「手順」の口で開いたときで、どこへも転がさない。
 * `failure` は最初の失敗の行。`lane` は開いたレーンの区画で、開くレーンを替えたとき。
 * `signal` は連れていく合図で、同じ行を続けて指しても変わる。
 */
export type StepsLanding =
  | { readonly kind: "top" }
  | { readonly kind: "failure"; readonly signal: number }
  | { readonly kind: "lane"; readonly signal: number }

/** 押したエージェントの帯かバッジ。`index` はエージェントの鍵。 */
export type SelectedWorkflowAgent =
  | { readonly kind: "none" }
  | { readonly kind: "agent"; readonly taskId: TaskId; readonly index: number }

/** 工程表で、今の行のほかに開いた行。`untouched` は面を開いてからどの行も押していない。`key` は行の鍵。 */
export type OpenedStage =
  | { readonly kind: "untouched" }
  | { readonly kind: "none" }
  | { readonly kind: "stage"; readonly key: string }

/**
 * 開いている詳細。手順の一覧とフェーズの詳細は同時に1つだけ開くので、判別合併型の1つの値で持つ。
 * `exchange` は開いたときのやり取り（`MainViewContent` の `exchange`）で、やり取りが替わると閉じて見える。
 * `segmentKey` は押した下線の区間の `key`。
 */
type WorkStripStepsOpened =
  | { readonly kind: "closed" }
  | {
      readonly kind: "steps"
      readonly exchange: number
      readonly landing: StepsLanding
      /** 畳んだ「済んだ n フェーズ」を開いたか。閉じると値ごと消える。 */
      readonly doneExpanded: boolean
      /** 今のフェーズの手順を全部開いたか。 */
      readonly stepsExpanded: boolean
      /** 工程表で開いた行。`doneExpanded` とは独立で、行を押しても畳みは変わらない。 */
      readonly openedStage: OpenedStage
      /** 全部の手順を出した工程表の手元の鍵。行の開閉とエージェントの選択で外れる。 */
      readonly expandedHand?: string
      /** 「ほか n 件」を開いた群。 */
      readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
      /** 畳んだ見出しから開いたワークフロースクリプト。いちばん新しいものは載せなくても開いている。 */
      readonly openedWorkflowRuns: readonly TaskId[]
      readonly selectedWorkflowAgent: SelectedWorkflowAgent
    }
  | { readonly kind: "phase"; readonly exchange: number; readonly segmentKey: string }

type WorkStripStepsState = {
  readonly opened: WorkStripStepsOpened
  /** 行やフェーズを指して開いた回数。合図を押すたびに変えるために数える。 */
  readonly landingCount: number
  /** 「手順」の口。そのやり取りで開いていれば閉じ、そうでなければ開く。 */
  readonly toggle: (exchange: number) => void
  /** 先頭を指して開く（開いていても閉じない）。 */
  readonly openAtTop: (exchange: number) => void
  /** 失敗した手順を指して開く。 */
  readonly openAtFailure: (exchange: number) => void
  /** 開くレーンを替えたとき、開いたレーンの区画へ連れていく。畳み・開きは残し、手順の一覧が開いていなければ何もしない。 */
  readonly landOnLane: (exchange: number) => void
  /** 下線の区間を押したとき。同じ区間の詳細が開いていれば閉じ、そうでなければ開く（手順の一覧は閉じる）。 */
  readonly togglePhase: (exchange: number, segmentKey: string) => void
  /** フェーズの詳細を閉じる。手順の一覧は触らない。 */
  readonly closePhase: () => void
  /** 全体の詳細だけを閉じる。フェーズの詳細は触らない。 */
  readonly closeSteps: () => void
  /** 手順の一覧もフェーズの詳細も閉じる。 */
  readonly close: () => void
  /** 畳んだ「済んだ n フェーズ」を開く。 */
  readonly expandDone: (exchange: number) => void
  /** 今のフェーズの手順を全部開く。 */
  readonly expandSteps: (exchange: number) => void
  /** ワークフローの図の群の「ほか n 件」を開く。 */
  readonly unfoldWorkflowColumn: (exchange: number, scope: DiagramScope, column: string) => void
  /** 畳んだワークフロースクリプトを開く。 */
  readonly openWorkflowRun: (exchange: number, taskId: TaskId) => void
  /** エージェントの帯かバッジを選ぶ。 */
  readonly selectWorkflowAgent: (exchange: number, taskId: TaskId, index: number) => void
  /** 工程表の行を開く。今の行のほかに開くのは1つだけ。 */
  readonly openStage: (exchange: number, key: string) => void
  /** 工程表の、今の行のほかに開いた行を閉じる。 */
  readonly closeStage: (exchange: number) => void
  /** 工程表の手元1つの手順を全部出す。 */
  readonly expandHand: (exchange: number, key: string) => void
}

const TOP = { kind: "top" } as const satisfies StepsLanding

function stepsOpenedOf(exchange: number, landing: StepsLanding): WorkStripStepsOpened {
  return {
    kind: "steps",
    exchange,
    landing,
    doneExpanded: false,
    stepsExpanded: false,
    openedStage: { kind: "untouched" },
    unfoldedWorkflowColumns: [],
    openedWorkflowRuns: [],
    selectedWorkflowAgent: { kind: "none" },
  }
}

export const useWorkStripSteps = create<WorkStripStepsState>()((set) => ({
  opened: { kind: "closed" },
  landingCount: 0,
  toggle: (exchange) => {
    set((state) => ({
      opened: isOpenFor(state.opened, exchange) ? { kind: "closed" } : stepsOpenedOf(exchange, TOP),
    }))
  },
  openAtTop: (exchange) => {
    set({ opened: stepsOpenedOf(exchange, TOP) })
  },
  openAtFailure: (exchange) => {
    set((state) => landedState(state, exchange, (signal) => ({ kind: "failure", signal })))
  },
  landOnLane: (exchange) => {
    set((state) => {
      if (state.opened.kind !== "steps" || state.opened.exchange !== exchange) {
        return state
      }
      const landingCount = state.landingCount + 1
      return {
        landingCount,
        opened: { ...state.opened, landing: { kind: "lane", signal: landingCount } },
      }
    })
  },
  togglePhase: (exchange, segmentKey) => {
    set((state) => ({
      opened:
        state.opened.kind === "phase" &&
        state.opened.exchange === exchange &&
        state.opened.segmentKey === segmentKey
          ? { kind: "closed" }
          : { kind: "phase", exchange, segmentKey },
    }))
  },
  closePhase: () => {
    set((state) => (state.opened.kind === "phase" ? { opened: { kind: "closed" } } : state))
  },
  closeSteps: () => {
    set((state) => (state.opened.kind === "steps" ? { opened: { kind: "closed" } } : state))
  },
  close: () => {
    set({ opened: { kind: "closed" } })
  },
  expandDone: (exchange) => {
    set((state) => withSteps(state, exchange, (steps) => ({ ...steps, doneExpanded: true })))
  },
  expandSteps: (exchange) => {
    set((state) => withSteps(state, exchange, (steps) => ({ ...steps, stepsExpanded: true })))
  },
  unfoldWorkflowColumn: (exchange, scope, column) => {
    set((state) =>
      withSteps(state, exchange, (steps) => ({
        ...steps,
        unfoldedWorkflowColumns: [...steps.unfoldedWorkflowColumns, { scope, column }],
      })),
    )
  },
  openWorkflowRun: (exchange, taskId) => {
    set((state) =>
      withSteps(state, exchange, (steps) => ({
        ...steps,
        openedWorkflowRuns: [...steps.openedWorkflowRuns, taskId],
      })),
    )
  },
  selectWorkflowAgent: (exchange, taskId, index) => {
    set((state) =>
      withSteps(state, exchange, (steps) => ({
        ...foldedHandOf(steps),
        selectedWorkflowAgent: { kind: "agent", taskId, index },
      })),
    )
  },
  openStage: (exchange, key) => {
    set((state) =>
      withSteps(state, exchange, (steps) => ({
        ...foldedHandOf(steps),
        openedStage: { kind: "stage", key },
      })),
    )
  },
  closeStage: (exchange) => {
    set((state) =>
      withSteps(state, exchange, (steps) => ({
        ...foldedHandOf(steps),
        openedStage: { kind: "none" },
      })),
    )
  },
  expandHand: (exchange, key) => {
    set((state) => withSteps(state, exchange, (steps) => ({ ...steps, expandedHand: key })))
  },
}))

onSessionSwitch(() => {
  useWorkStripSteps.getState().close()
})

type OpenedSteps = Extract<WorkStripStepsOpened, { readonly kind: "steps" }>

/** そのやり取りで手順の一覧が開いているときだけ書き、ほかはそのまま返す。 */
function withSteps(
  state: WorkStripStepsState,
  exchange: number,
  update: (steps: OpenedSteps) => OpenedSteps,
): WorkStripStepsState | Pick<WorkStripStepsState, "opened"> {
  return state.opened.kind === "steps" && state.opened.exchange === exchange
    ? { opened: update(state.opened) }
    : state
}

function foldedHandOf(steps: OpenedSteps): OpenedSteps {
  const { expandedHand: _expandedHand, ...rest } = steps
  return rest
}

function landedState(
  state: WorkStripStepsState,
  exchange: number,
  landingOf: (signal: number) => StepsLanding,
): Pick<WorkStripStepsState, "opened" | "landingCount"> {
  const landingCount = state.landingCount + 1
  return { landingCount, opened: stepsOpenedOf(exchange, landingOf(landingCount)) }
}

function isOpenFor(opened: WorkStripStepsOpened, exchange: number): boolean {
  return opened.kind === "steps" && opened.exchange === exchange
}
