// 進み具合のプログレスバーの「手順」で開く依頼の手順の一覧が、どのやり取りで開いているか。
// 帯の外（失敗の表示）からも、失敗した手順を指して開けるよう、store に持つ。

import { isDeepEqual } from "remeda"
import { create } from "zustand"

import type { TaskId } from "../../../../../shared/session-driver/task-id.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"

/** 工程表の持ち主。`main` はメインのワークプラン、`lane` はレーン1本の実行。 */
export type SheetOwner = { readonly kind: "main" } | { readonly kind: "lane"; readonly run: TaskId }

export const MAIN_SHEET = { kind: "main" } as const satisfies SheetOwner

/**
 * 開いた一覧をどこへ連れていくか。`top` は「手順」の口で開いたときで、どこへも転がさない。
 * `failure` は最初の失敗の行。`lane` は開いたレーンの区画で、開くレーンを替えたとき。
 * `signal` は連れていく合図で、同じ行を続けて指しても変わる。
 */
export type StepsLanding =
  | { readonly kind: "top" }
  | { readonly kind: "failure"; readonly signal: number }
  | { readonly kind: "lane"; readonly signal: number }

/**
 * 今の行のほかに開いた行。`untouched` は面を開いてからどの行も押していない。`key` は行の鍵。
 * `sheet` の `main` は、レーンの並びの下の「メインの工程」の項。行の鍵は工程表をまたいで重なるので組で持つ。
 */
export type OpenedStage =
  | { readonly kind: "untouched" }
  | { readonly kind: "none" }
  | { readonly kind: "stage"; readonly sheet: "open" | "main"; readonly key: string }

/** 利用者が面の中で開いたもの。`owner` の工程表が開いているあいだだけ効く。 */
export type SheetTouch = {
  readonly owner: SheetOwner
  /** 畳んだ「済んだ n フェーズ」を開いたか。 */
  readonly doneExpanded: boolean
  /** `doneExpanded` とは独立で、行を押しても畳みは変わらない。 */
  readonly stage: OpenedStage
  /** 手元を出すエージェント。`index` は実行の中の鍵。 */
  readonly agent?: { readonly run: TaskId; readonly index: number }
  /** 全部の手順を出した手元の鍵。行の開閉とエージェントの選択で外れる。 */
  readonly expandedHand?: string
  /** 「ほか n 件」を開いた行の鍵。 */
  readonly unfoldedStages: readonly string[]
}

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
      /** まだ何も開いていなければ無い。 */
      readonly touch?: SheetTouch
      /** 全部のレーンが決着したあとに押して開いた1つ。ピルがレーンか「メイン」を出しているあいだは読まない。 */
      readonly openedOwner?: SheetOwner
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
  /** 開くレーンを替えたとき、開いたレーンの区画へ連れていく。手順の一覧が開いていなければ何もしない。 */
  readonly landOnLane: (exchange: number) => void
  /** 下線の区間を押したとき。同じ区間の詳細が開いていれば閉じ、そうでなければ開く（手順の一覧は閉じる）。 */
  readonly togglePhase: (exchange: number, segmentKey: string) => void
  /** フェーズの詳細を閉じる。手順の一覧は触らない。 */
  readonly closePhase: () => void
  /** 全体の詳細だけを閉じる。フェーズの詳細は触らない。 */
  readonly closeSteps: () => void
  /** 手順の一覧もフェーズの詳細も閉じる。 */
  readonly close: () => void
  /** 面の中で開いたものを、全部開く前に戻す。 */
  readonly resetTouch: (exchange: number) => void
  /** 全部のレーンが決着したあとに、工程表を1つだけ開いてそこへ連れていく。面の中で開いたものは戻す。 */
  readonly openSheet: (exchange: number, owner: SheetOwner) => void
  /** 畳んだ「済んだ n フェーズ」を開く。 */
  readonly expandDone: (exchange: number, owner: SheetOwner) => void
  /** 行の「ほか n 件」を開く。 */
  readonly unfoldStage: (exchange: number, owner: SheetOwner, key: string) => void
  /** 担当のバッジを選ぶ。 */
  readonly selectAgent: (exchange: number, owner: SheetOwner, run: TaskId, index: number) => void
  /** 行を開く。今の行のほかに開くのは1つだけ。 */
  readonly openStage: (
    exchange: number,
    owner: SheetOwner,
    stage: { readonly sheet: "open" | "main"; readonly key: string },
  ) => void
  /** 今の行のほかに開いた行を閉じる。 */
  readonly closeStage: (exchange: number, owner: SheetOwner) => void
  /** 手元1つの手順を全部出す。 */
  readonly expandHand: (exchange: number, owner: SheetOwner, key: string) => void
}

const TOP = { kind: "top" } as const satisfies StepsLanding

/** `owner` の工程表で開いたもの。違う工程表で開いたものは効かない。 */
export function sheetTouchOf(touch: SheetTouch | undefined, owner: SheetOwner): SheetTouch {
  return touch !== undefined && isDeepEqual(touch.owner, owner) ? touch : untouchedOf(owner)
}

function untouchedOf(owner: SheetOwner): SheetTouch {
  return { owner, doneExpanded: false, stage: { kind: "untouched" }, unfoldedStages: [] }
}

export const useWorkStripSteps = create<WorkStripStepsState>()((set) => ({
  opened: { kind: "closed" },
  landingCount: 0,
  toggle: (exchange) => {
    set((state) => ({
      opened: isOpenFor(state.opened, exchange)
        ? { kind: "closed" }
        : { kind: "steps", exchange, landing: TOP },
    }))
  },
  openAtTop: (exchange) => {
    set({ opened: { kind: "steps", exchange, landing: TOP } })
  },
  openAtFailure: (exchange) => {
    set((state) => {
      const landingCount = state.landingCount + 1
      return {
        landingCount,
        opened: { kind: "steps", exchange, landing: { kind: "failure", signal: landingCount } },
      }
    })
  },
  landOnLane: (exchange) => {
    set((state) => landedOnLane(state, exchange, (steps) => steps))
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
  resetTouch: (exchange) => {
    set((state) => withSteps(state, exchange, withoutTouch))
  },
  openSheet: (exchange, owner) => {
    set((state) =>
      landedOnLane(state, exchange, (steps) => ({ ...withoutTouch(steps), openedOwner: owner })),
    )
  },
  expandDone: (exchange, owner) => {
    set((state) => withTouch(state, exchange, owner, (touch) => ({ ...touch, doneExpanded: true })))
  },
  unfoldStage: (exchange, owner, key) => {
    set((state) =>
      withTouch(state, exchange, owner, (touch) => ({
        ...touch,
        unfoldedStages: [...touch.unfoldedStages, key],
      })),
    )
  },
  selectAgent: (exchange, owner, run, index) => {
    set((state) =>
      withTouch(state, exchange, owner, (touch) => ({
        ...foldedHandOf(touch),
        agent: { run, index },
      })),
    )
  },
  openStage: (exchange, owner, stage) => {
    set((state) =>
      withTouch(state, exchange, owner, (touch) => ({
        ...foldedHandOf(touch),
        stage: { kind: "stage", ...stage },
      })),
    )
  },
  closeStage: (exchange, owner) => {
    set((state) =>
      withTouch(state, exchange, owner, (touch) => ({
        ...foldedHandOf(touch),
        stage: { kind: "none" },
      })),
    )
  },
  expandHand: (exchange, owner, key) => {
    set((state) => withTouch(state, exchange, owner, (touch) => ({ ...touch, expandedHand: key })))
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

function withTouch(
  state: WorkStripStepsState,
  exchange: number,
  owner: SheetOwner,
  update: (touch: SheetTouch) => SheetTouch,
): WorkStripStepsState | Pick<WorkStripStepsState, "opened"> {
  return withSteps(state, exchange, (steps) => ({
    ...steps,
    touch: update(sheetTouchOf(steps.touch, owner)),
  }))
}

function withoutTouch(steps: OpenedSteps): OpenedSteps {
  const { touch: _touch, ...rest } = steps
  return rest
}

function foldedHandOf(touch: SheetTouch): SheetTouch {
  const { expandedHand: _expandedHand, ...rest } = touch
  return rest
}

function landedOnLane(
  state: WorkStripStepsState,
  exchange: number,
  update: (steps: OpenedSteps) => OpenedSteps,
): WorkStripStepsState | Pick<WorkStripStepsState, "opened" | "landingCount"> {
  if (state.opened.kind !== "steps" || state.opened.exchange !== exchange) {
    return state
  }
  const landingCount = state.landingCount + 1
  return {
    landingCount,
    opened: { ...update(state.opened), landing: { kind: "lane", signal: landingCount } },
  }
}

function isOpenFor(opened: WorkStripStepsOpened, exchange: number): boolean {
  return opened.kind === "steps" && opened.exchange === exchange
}
