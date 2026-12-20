// ハブのサイドバーの行の形（部屋・起動中・失敗）と部屋の持ち主、生きている所在から並べる部屋と持ち主を選ぶ純粋な関数。
// 外の世界に触らない。

import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { compareRoomOrder, type Room, type RoomRepository } from "./room-grid.ts"

/** ハブが起こした子1つ。`index` はログの `<index>.log` と操作の宛先になる子の番号。 */
export type HubChild = {
  readonly index: number
  readonly pid: number
  readonly cwd: string
  readonly logPath: string
}

/** 部屋の持ち主。`external` は止める相手を型で持たない。 */
export type RoomOwner =
  | { readonly kind: "spawned"; readonly child: HubChild }
  | { readonly kind: "external" }

/** 起動中の行の段。`worktree`・`setup` は部屋を起こす前の準備（作業ツリーを作る・依存を入れる）。 */
export type StartingStep = "worktree" | "setup" | "room"

export type PreparingStep = Exclude<StartingStep, "room">

/** 段ごとの起動中の行の字。 */
export const STARTING_STEPS = {
  worktree: "作業ツリーを作っている（git worktree add）…",
  setup: "依存を入れている（pnpm install）…",
  room: "部屋を起こしている…",
} as const satisfies Record<StartingStep, string>

/** 子を起こすときの失敗。 */
export type StartFailedReason = "spawn-error" | "exited" | "timeout"

/** 子を起こすときの失敗と、所在を出したあとで子が自分で終わった `ended` と、準備の段の失敗。 */
export type FailedReason = StartFailedReason | "ended" | PreparingStep

/**
 * 失敗の理由ごとの、行の状態の語と説明と、同じ cwd で起こし直せるか。端末の一覧とサイドバーの行がこの表を読む。
 * 準備の失敗は作りかけの置き場が残るだけなので起こし直さない。
 */
export const FAILED_REASONS = {
  "spawn-error": {
    status: "起こせなかった",
    detail: "プロセスを起こせなかった",
    restartable: true,
  },
  exited: { status: "起こせなかった", detail: "所在を書く前に終わった", restartable: true },
  timeout: {
    status: "起こせなかった",
    detail: "待っても所在が出なかったので止めた",
    restartable: true,
  },
  ended: {
    status: "終わった",
    detail: "部屋が終わった（落ちたか、中で終えた）",
    restartable: true,
  },
  worktree: { status: "作れなかった", detail: "作業ツリーを作れなかった", restartable: false },
  setup: {
    status: "起こせなかった",
    detail: "依存を入れられなかった（作業ツリーは残した）",
    restartable: false,
  },
} as const satisfies Record<
  FailedReason,
  {
    readonly status: "起こせなかった" | "終わった" | "作れなかった"
    readonly detail: string
    readonly restartable: boolean
  }
>

/**
 * 起動中と失敗の行の、表示のための場所。`worktree` は cwd の末尾のディレクトリ名。
 * `repositoryCwd` は、まだ無い置き場（作っている作業ツリー）の代わりにリポジトリを読む実在の cwd。
 */
type SlotPlace = {
  readonly index: number
  readonly cwd: string
  readonly logPath: string
  readonly worktree: string
  readonly repository?: RoomRepository
  readonly repositoryCwd?: string
}

/** サイドバーの行1つ。マスと番号を持つのは `running` だけ。`message` は準備の失敗の個別の理由。 */
export type RoomSlot =
  | (SlotPlace & { readonly kind: "starting"; readonly step: StartingStep })
  | (SlotPlace & {
      readonly kind: "failed"
      readonly reason: FailedReason
      readonly message?: string
    })
  | { readonly kind: "running"; readonly room: Room; readonly owner: RoomOwner }

export type RunningSlot = Extract<RoomSlot, { readonly kind: "running" }>

/** マスを持たない行。 */
export type RowOnlySlot = Exclude<RoomSlot, { readonly kind: "running" }>

export type ListedLocation = {
  readonly location: InstanceLocation
  readonly owner: RoomOwner
}

/** 起こす前から決まる子の枠。起こせなかった子は pid を持たない。 */
export type ChildPlace = Omit<HubChild, "pid">

/**
 * ハブが起こした子の今。起こせなかった子は pid を持たない。
 * `preparing` は子を起こす前の準備のあいだで、pid を持たず、まだ無い置き場の代わりにリポジトリを `repositoryCwd` で読む。
 */
export type HubChildState =
  | (ChildPlace & {
      readonly kind: "preparing"
      readonly step: PreparingStep
      readonly repositoryCwd: string
    })
  | (ChildPlace & { readonly kind: "starting"; readonly pid?: number })
  | { readonly kind: "running"; readonly child: HubChild }
  | { readonly kind: "stopping"; readonly child: HubChild }
  | (ChildPlace & {
      readonly kind: "failed"
      readonly reason: FailedReason
      readonly repositoryCwd?: string
      readonly message?: string
    })

/**
 * 子の今を動かす出来事。`exited` は子のプロセスが終わったこと。
 * `stepped`・`spawned`・`prepare-failed` は準備のあいだの段の進み・準備が済んで子を起こしたこと・準備の失敗。
 */
export type HubChildEvent =
  | { readonly kind: "located" }
  | { readonly kind: "start-failed"; readonly reason: StartFailedReason }
  | { readonly kind: "stop" }
  | { readonly kind: "exited" }
  | { readonly kind: "stepped"; readonly step: PreparingStep }
  | { readonly kind: "spawned"; readonly pid?: number }
  | { readonly kind: "prepare-failed"; readonly reason: PreparingStep; readonly message: string }

/** 準備に渡す手綱。段を進め、準備の出力をその子のログへ書き、止める合図を受ける。 */
export type PreparationReport = {
  readonly step: (step: PreparingStep) => void
  readonly log: (text: string) => void
  readonly signal: AbortSignal
}

/** 準備の決着。`failed` の `message` は行に出す個別の理由。 */
export type PreparationOutcome =
  | { readonly kind: "ready" }
  | { readonly kind: "failed"; readonly reason: PreparingStep; readonly message: string }

/** 所在が子 `pid` のものか。別の作業ツリーではチェックアウトへの委譲で孫が所在を書き、孫の親が子になる。 */
export function isChildLocation(location: InstanceLocation, pid: number): boolean {
  return location.pid === pid || location.ppid === pid
}

/**
 * 生きている所在から並べる所在と持ち主を `compareRoomOrder` の順で選ぶ。
 * 起動中の子（`startingPids`）の所在は起動中の行だけに出すので並べない。
 * `children`（動いている・止めている子）の所在は `spawned`、ほかの疑似セッションは並べず、残りは `external`。
 */
export function listedLocations(
  live: readonly InstanceLocation[],
  hub: { readonly startingPids: readonly number[]; readonly children: readonly HubChild[] },
): readonly ListedLocation[] {
  return live
    .flatMap((location): readonly ListedLocation[] => {
      if (hub.startingPids.some((pid) => isChildLocation(location, pid))) {
        return []
      }
      const child = hub.children.find((candidate) => isChildLocation(location, candidate.pid))
      if (child !== undefined) {
        return [{ location, owner: { kind: "spawned", child } }]
      }
      return location.driver === "fake" ? [] : [{ location, owner: { kind: "external" } }]
    })
    .toSorted((a, b) => compareRoomOrder(a.location, b.location))
}

/** 子の今に依らない、起こしたときの番号・cwd・ログ。 */
export function childPlaceOf(state: HubChildState): ChildPlace {
  if (state.kind === "running" || state.kind === "stopping") {
    const { index, cwd, logPath } = state.child
    return { index, cwd, logPath }
  }
  return { index: state.index, cwd: state.cwd, logPath: state.logPath }
}

/** 子の今から、`listedLocations` に渡す起動中の pid と、所在を持ち主に結ぶ子（動いている・止めている）を取り出す。 */
export function hubChildrenOf(states: readonly HubChildState[]): {
  readonly startingPids: readonly number[]
  readonly children: readonly HubChild[]
} {
  return {
    startingPids: states.flatMap((state) =>
      state.kind === "starting" && state.pid !== undefined ? [state.pid] : [],
    ),
    children: states.flatMap((state) =>
      state.kind === "running" || state.kind === "stopping" ? [state.child] : [],
    ),
  }
}

/**
 * 出来事で次の子の今を返す。`undefined` は行が消える（止めた子が終わった・失敗の行を消した）。
 * 表にない組は今をそのまま返す。起動中に子が終わったときの決着（`exited`）は所在の読み直しが `start-failed` で付ける。
 */
export function nextChildState(
  state: HubChildState,
  event: HubChildEvent,
): HubChildState | undefined {
  switch (state.kind) {
    case "preparing":
      return nextPreparingState(state, event)
    case "starting":
      return nextStartingState(state, event)
    case "running":
      if (event.kind === "exited") {
        const { index, cwd, logPath } = state.child
        return { kind: "failed", index, cwd, logPath, reason: "ended" }
      }
      return event.kind === "stop" ? { kind: "stopping", child: state.child } : state
    case "stopping":
      return event.kind === "exited" ? undefined : state
    case "failed":
      return event.kind === "stop" ? undefined : state
  }
}

function nextPreparingState(
  state: Extract<HubChildState, { readonly kind: "preparing" }>,
  event: HubChildEvent,
): HubChildState | undefined {
  const { index, cwd, logPath, repositoryCwd } = state
  switch (event.kind) {
    case "stepped":
      return event.step === state.step ? state : { ...state, step: event.step }
    case "spawned":
      return {
        kind: "starting",
        index,
        cwd,
        logPath,
        ...(event.pid === undefined ? {} : { pid: event.pid }),
      }
    case "prepare-failed":
      return {
        kind: "failed",
        index,
        cwd,
        logPath,
        reason: event.reason,
        message: event.message,
        repositoryCwd,
      }
    case "stop":
      return undefined
    case "located":
    case "start-failed":
    case "exited":
      return state
  }
}

function nextStartingState(
  state: Extract<HubChildState, { readonly kind: "starting" }>,
  event: HubChildEvent,
): HubChildState | undefined {
  const { index, cwd, logPath, pid } = state
  switch (event.kind) {
    case "located":
      return pid === undefined ? state : { kind: "running", child: { index, pid, cwd, logPath } }
    case "start-failed":
      return { kind: "failed", index, cwd, logPath, reason: event.reason }
    case "stop":
      return pid === undefined
        ? undefined
        : { kind: "stopping", child: { index, pid, cwd, logPath } }
    case "exited":
    case "stepped":
    case "spawned":
    case "prepare-failed":
      return state
  }
}
