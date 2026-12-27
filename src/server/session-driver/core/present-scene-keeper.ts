// いまの様子の記録役。駆動1代につき1つで、前に渡した値と依頼の時刻と最後の使用量を持つ。
// 起こし直したら代ごと作り直すので全部を忘れる。`/clear` では前に渡した値だけを忘れ、次の入力でいまの材料を渡し直す。

import type { PresentSceneKind } from "../../../shared/diagnostic/present-scene.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { PlanUsage, PlanUsageReport } from "../../../shared/usage/plan-usage.ts"
import {
  deliverPresentScene,
  EMPTY_PRESENT_SCENE_MEMORY,
  type PresentSceneMemory,
  presentSceneKinds,
  presentSceneNote,
} from "./present-scene-delivery.ts"
import type { EstimateFit } from "./present-scene-estimate-fit.ts"
import {
  type DoneTodayRead,
  type DraftBacklogRead,
  type EarlierTimes,
  isWorkBreak,
  type NextTask,
  presentSceneOf,
} from "./present-scene.ts"
import { isResentRequest } from "./resent-request.ts"

/** 駆動の外にある材料を読む口。どの口も例外を投げない。 */
export type PresentSceneSource = {
  /** その時刻（エポックミリ秒）のローカルの時（0〜23）。 */
  readonly localHourAt: (at: number) => number
  /** 組み直した履歴の時刻。 */
  readonly earlierTimes: () => Promise<EarlierTimes>
  readonly doneToday: () => Promise<DoneTodayRead>
  readonly nextTask: () => NextTask
  /** その時刻（エポックミリ秒）の仕分け待ちのドラフトの溜まり。 */
  readonly draftBacklog: (at: number) => DraftBacklogRead
  /** その時刻（エポックミリ秒）の見積もりの当たり具合。 */
  readonly estimateFit: (at: number) => EstimateFit
}

export type PresentSceneKeeper = {
  /** 駆動が流すイベントを観る。 */
  readonly observe: (event: SessionEvent) => void
  /** 画面が引いたプラン使用量を覚える。 */
  readonly notePlanUsage: (report: PlanUsageReport) => void
  /** いま渡す文面を取り出す（渡すものが無ければ空文字列）。 */
  readonly take: () => Promise<string>
}

/**
 * 記録役を作る。`take` は口を待ち終えてから、導く・決める・覚えを更新するまでを同期で続ける。
 * 渡したものがあるときだけ、種類の語を `notify` へ知らせる（文面は知らせない）。
 */
export function createPresentSceneKeeper(
  source: PresentSceneSource,
  now: () => number,
  notify: (kinds: readonly PresentSceneKind[]) => void,
): PresentSceneKeeper {
  let memory: PresentSceneMemory = EMPTY_PRESENT_SCENE_MEMORY
  let requestTimes: readonly number[] = []
  let asideTimes: readonly number[] = []
  // ターンが閉じてから次のターンが開くまでのあいだだけ持つ。
  let idleSince: number | undefined
  // 委譲先・ワークフロースクリプトが走っているあいだは、ターンが閉じていても空きにしない（残ったシェルは数えない）。
  let delegating = false
  let workBrokenAt: number | undefined
  let firstOpenedAt: number | undefined
  const noteBreak = (at: number): void => {
    if (!delegating && idleSince !== undefined && isWorkBreak(idleSince, at)) {
      workBrokenAt = at
      idleSince = undefined
    }
  }
  const openTurn = (at: number): void => {
    firstOpenedAt ??= at
    noteBreak(at)
    idleSince = undefined
  }
  let planUsage: { readonly kind: "known"; readonly usage: PlanUsage } | { readonly kind: "none" } =
    {
      kind: "none",
    }

  return {
    observe: (event) => {
      switch (event.kind) {
        case "request": {
          const at = now()
          openTurn(at)
          if (!isResentRequest(event)) {
            requestTimes = [...requestTimes, at]
          }
          return
        }
        case "aside": {
          const at = now()
          openTurn(at)
          asideTimes = [...asideTimes, at]
          return
        }
        case "turn-started":
        case "turn-resumed":
        case "progress-nudged":
          openTurn(now())
          return
        case "turn-finished":
          idleSince = now()
          return
        case "background-tasks-changed":
          // 走っていた委譲先が終わった時点から、空きを測り直す。
          if (delegating && idleSince !== undefined) {
            idleSince = now()
          }
          delegating = event.tasks.some(({ kind }) => kind === "agent" || kind === "workflow")
          return
        case "conversation-cleared":
          memory = EMPTY_PRESENT_SCENE_MEMORY
          return
        default:
          return
      }
    },
    notePlanUsage: (report) => {
      if (report.kind === "ready") {
        planUsage = { kind: "known", usage: report.usage }
      }
    },
    take: async () => {
      const [earlier, done] = await Promise.all([source.earlierTimes(), source.doneToday()])
      const at = now()
      // 委譲の返却は、ターンの開きを観る前に取り出されることがある。
      noteBreak(at)
      const openedAt = firstOpenedAt ?? at
      const brokenSinceEarlier =
        earlier.lastActiveAt !== undefined && isWorkBreak(earlier.lastActiveAt, openedAt)
          ? openedAt
          : undefined
      const next = source.nextTask()
      const drafts = source.draftBacklog(at)
      const scene = presentSceneOf({
        now: at,
        hour: source.localHourAt(at),
        requestTimes: [...earlier.requestTimes, ...requestTimes],
        asideTimes: [...earlier.asideTimes, ...asideTimes],
        workBrokenAt: workBrokenAt ?? brokenSinceEarlier,
        doneToday: done.kind === "known" ? done.count : undefined,
        planUsage: planUsage.kind === "known" ? planUsage.usage : undefined,
        nextTaskId: next.kind === "known" ? next.id : undefined,
        draftBacklog: drafts.kind === "known" ? drafts.backlog : undefined,
        estimateFit: source.estimateFit(at),
      })
      const decided = deliverPresentScene(memory, scene)
      memory = decided.memory
      const kinds = presentSceneKinds(decided.delivery)
      if (kinds.length > 0) {
        notify(kinds)
      }
      return presentSceneNote(decided.delivery)
    },
  }
}
