// 「依頼の手順」（帯の「いまの作業」の札を押すと開く一覧）を、確定した記録（`SessionRecord`）から導く。

import {
  currentLaneWorkPlans,
  laneTrailOf,
  type LaneWorkPlan,
} from "../../shared/session/lane-work-plan.ts"
import type {
  BackgroundEnd,
  CarriedLane,
  RecordTime,
  SessionRecord,
} from "../../shared/session/session-record.ts"
import type { ToolRecord } from "../../shared/session/tool-record.ts"
import { isWorkPlanRecord, nextWorkPlan } from "../../shared/session/work-plan-fold.ts"
import { currentWorkPlanTrail, type WorkPlanTrail } from "../../shared/session/work-plan-trail.ts"
import {
  currentPhaseOf,
  type LatestWorkPlan,
  type WorkPhase,
} from "../../shared/session/work-plan.ts"
import type { ClippedText } from "../../shared/utils/clip-text.ts"

/**
 * 依頼の手順1件の進み具合。`failed` の `output` は失敗の中身（`<details>` で開いて読む）。
 * `done` / `failed` が持つ `finishedAt` は所要時間の計算に使う（`toolDuration`）。
 */
export type TurnStepStatus =
  | { readonly kind: "running" }
  | { readonly kind: "done"; readonly finishedAt: RecordTime }
  | { readonly kind: "failed"; readonly output: ClippedText; readonly finishedAt: RecordTime }

/**
 * いちばん新しい依頼（ターン）の中で claude が呼んだツール1回ぶん。
 * 引数はここまで持ち込み、要約は表示側が作る（要約に会話の断片が入りうることは、呼び出し側が承知した上で使う）。
 */
export type TurnStep = {
  readonly toolUseId: string
  readonly name: string
  readonly input: unknown
  /** サブエージェントの中で動いたか（`tool-started` の `parentToolUseId` があるか）。 */
  readonly nested: boolean
  readonly startedAt: RecordTime
  readonly status: TurnStepStatus
  readonly backgroundEnd: BackgroundEnd
  /** 始まったときのワークプランのフェーズ（{@link WorkPhase}）。 */
  readonly phase: WorkPhase
}

/** 依頼の中のレーン1本。レーン・ワークプランと、そのレーンの所要を計る記録の並び（{@link laneTrailOf}）。 */
export type TurnLane = LaneWorkPlan & { readonly trail: WorkPlanTrail }

/** 前の依頼から持ち越したレーン1本。所要は最初の記録から、依頼で区間を閉じずに測る。 */
export type CarriedTurnLane = CarriedLane & { readonly trail: WorkPlanTrail }

/**
 * {@link currentTurnSteps} の戻り値。「依頼が一度も無い」と「依頼はあるが手順が0件」を
 * 分ける（帯の一覧では出す文面が違う）。`plan` はその依頼で最後に渡されたワークプラン、
 * `trail` はフェーズの所要を計る記録の並び（{@link currentWorkPlanTrail}。止めて再開した依頼の記録も引き継ぐ）。
 * `lanes` はその依頼のレーンで、レーンの開始の順。レーンが無ければ空。
 * `carriedLanes` は前の依頼から持ち越したレーンで、`lanes` には入れない。
 */
export type TurnStepList =
  | { readonly kind: "no-request" }
  | {
      readonly kind: "turn"
      readonly steps: readonly TurnStep[]
      readonly plan: LatestWorkPlan
      readonly trail: WorkPlanTrail
      readonly lanes: readonly TurnLane[]
      readonly carriedLanes: readonly CarriedTurnLane[]
    }

/**
 * 記録から、最後の `request` より後の `tool` の記録を拾って、依頼の手順を古い→新しいの順で返す。
 * 範囲は依頼1つで、「直近の何件」ではない。
 *
 * - 依頼が一度も無ければ `{ kind: "no-request" }`。0件の配列（依頼はあったがまだツールを使っていない）とは型で区別する
 * - 結果の届いていない手順は running のまま返す（ターンが終わっても、依頼が終わっても。バックグラウンドで走り続けるものがあるため）。
 *   ただし `sessionEnded` が true のときは running の手順を落とす（セッションが終わったあとは実行中の印を出さない）
 * - 手順のフェーズは、その手順より前で最後の `work-plan` の記録の今のフェーズ
 */
export function currentTurnSteps(
  records: readonly SessionRecord[],
  sessionEnded: boolean,
): TurnStepList {
  const requestIndex = records.findLastIndex((record) => record.kind === "request")
  if (requestIndex < 0) {
    return { kind: "no-request" }
  }

  const steps: TurnStep[] = []
  const trail = currentWorkPlanTrail(records)
  let plan: LatestWorkPlan = { kind: "none" }
  const turnRecords = records.slice(requestIndex + 1)
  for (const record of turnRecords) {
    if (isWorkPlanRecord(record)) {
      plan = nextWorkPlan(plan, record)
    } else if (record.kind === "tool" && !(sessionEnded && record.status.kind === "running")) {
      steps.push(toTurnStep(record, currentPhaseOf(plan)))
    }
  }
  const laneSet = currentLaneWorkPlans(turnRecords)
  const lanes = laneSet.own.map((lane): TurnLane => ({
    ...lane,
    trail: laneTrailOf(turnRecords, lane.lane.taskId),
  }))
  const carriedLanes = laneSet.carried.map((lane): CarriedTurnLane => ({
    ...lane,
    trail: laneTrailOf(records, lane.lane.taskId, "continues"),
  }))
  return { kind: "turn", steps, plan, trail, lanes, carriedLanes }
}

function toTurnStep(record: ToolRecord, phase: WorkPhase): TurnStep {
  return {
    phase,
    toolUseId: record.toolUseId,
    name: record.name,
    input: record.input,
    nested: record.nested,
    startedAt: record.startedAt,
    backgroundEnd: record.backgroundEnd,
    status:
      record.status.kind === "running"
        ? { kind: "running" }
        : record.status.result.kind === "failed"
          ? {
              kind: "failed",
              output: record.status.result.output,
              finishedAt: record.status.finishedAt,
            }
          : { kind: "done", finishedAt: record.status.finishedAt },
  }
}
