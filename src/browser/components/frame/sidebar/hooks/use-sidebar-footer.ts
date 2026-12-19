// サイドバーの下端の帯のロジック。
// コンテキストの使用量とプラン使用量はここで1回だけ取って、目盛りと詳しい面の両方へ配る（取り直しを2重にしない）。
// コンテキストはトークン消費の画面の札と同じ `refetchKey` を渡すので、`useQuery` の cache 1本に相乗りする。
//
// 取り直しのあいだは目盛りの口に `aria-busy` を立てる（面を閉じていても立つ）。
// E2E の「DOM が落ち着くまで待つ」判定はこれを見て、ターンの終わりに始まった取り直しが終わるまで撮らない。
// 目盛りの口には、出している値を取ったときの `finishedTurnCount` を `data-finished-turn-count` に出す（値を出していない間は出さない）。

import { useId, useRef, useState, type RefObject } from "react"

import { type UseContextUsageResult, useContextUsage } from "../../../../domain/context-usage.ts"
import { useDismissSignal } from "../../../../hooks/use-dismiss-signal.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import { formatCount } from "../../../../utils/format-count.ts"
import { isContextUsageWarn } from "../domain/context-usage-warn.ts"
import {
  isPlanWindowWarn,
  modelWindowsOf,
  windowsOf,
  type WindowDisplay,
} from "../domain/plan-window.ts"
import { modelMeterId, type UsageMeterId } from "../domain/usage-meter-id.ts"
import type { UsageSource } from "../domain/usage-source.ts"
import { type UsePlanUsageResult, usePlanUsage } from "./use-plan-usage.ts"

const PLACEHOLDER = "—"

/**
 * 「ctx 61%」のように、短い語・割合・細い棒で出す帯の1つ分。コンテキスト・5時間・7日・モデルごとの7日が同じ形。
 * `compact` は自動圧縮が始まる位置（棒の縦の線）で、コンテキストだけが持つ。
 */
export type UsageMeterView = {
  readonly id: UsageMeterId
  /** 略さない語。`title` に使う。 */
  readonly word: string
  /** 目盛りに出す短い語（`5h` など）。帯を1行に収めるため。 */
  readonly label: string
  readonly ariaLabel: string
  readonly percentageText: string
  /** 塗る幅（%）。 */
  readonly fillWidth: number
  readonly compact: { readonly kind: "none" } | { readonly kind: "at"; readonly position: number }
  readonly warn: boolean
  readonly busy: boolean
  readonly source: UsageSource
}

export type ContextGauge = UsageMeterView

export type PlanGauge = {
  readonly fiveHour: UsageMeterView
  readonly sevenDay: UsageMeterView
  /** モデルごとの7日間枠。サーバが知らせた分だけ並ぶ。 */
  readonly models: readonly UsageMeterView[]
}

type UsagePanel =
  | { readonly kind: "closed" }
  | { readonly kind: "open"; readonly meter: UsageMeterId }

export type SidebarFooterView = {
  readonly ref: RefObject<HTMLDivElement | null>
  readonly panel: UsagePanel
  readonly detailId: string
  readonly onToggle: (meter: UsageMeterId) => void
  readonly contextUsage: UseContextUsageResult
  readonly planUsage: UsePlanUsageResult
  readonly contextGauge: ContextGauge
  readonly planGauge: PlanGauge
}

export function useSidebarFooter(): SidebarFooterView {
  const finishedTurnCount = useSession((session) => session.state.finishedTurnCount)
  const contextUsage = useContextUsage(rpc.contextUsage.report, finishedTurnCount)
  const planUsage = usePlanUsage(finishedTurnCount)
  const [panel, setPanel] = useState<UsagePanel>({ kind: "closed" })
  const ref = useRef<HTMLDivElement>(null)
  const detailId = useId()

  useDismissSignal({
    open: panel.kind === "open",
    rootRefs: [ref],
    onDismiss: () => {
      setPanel({ kind: "closed" })
    },
  })

  return {
    ref,
    panel,
    detailId,
    onToggle: (meter) => {
      setPanel((was) =>
        was.kind === "open" && was.meter === meter ? { kind: "closed" } : { kind: "open", meter },
      )
    },
    contextUsage,
    planUsage,
    contextGauge: toContextGauge(contextUsage, finishedTurnCount),
    planGauge: toPlanGauge(planUsage),
  }
}

/** `useContextUsage` は前の鍵の値を持ち越さないので、値を出していればいまの鍵で取った値。 */
function toContextGauge(usage: UseContextUsageResult, finishedTurnCount: number): ContextGauge {
  return {
    id: "context",
    word: "コンテキスト",
    label: "ctx",
    ariaLabel: contextGaugeLabel(usage),
    percentageText: usage.kind === "ready" ? `${String(usage.percentage)}%` : PLACEHOLDER,
    fillWidth: usage.kind === "ready" ? Math.min(usage.percentage, 100) : 0,
    compact:
      usage.kind === "ready" && usage.maxTokens > 0
        ? {
            kind: "at",
            position: Math.min(
              ((usage.totalTokens + usage.untilCompactTokens) / usage.maxTokens) * 100,
              100,
            ),
          }
        : { kind: "none" },
    warn: isContextUsageWarn(usage),
    busy: usage.kind === "pending",
    source: usage.kind === "pending" ? { kind: "none" } : { kind: "after", finishedTurnCount },
  }
}

function toPlanGauge(planUsage: UsePlanUsageResult): PlanGauge {
  const windows = windowsOf(planUsage.state)
  const unreadable: WindowDisplay = {
    utilization: undefined,
    resetsAt: undefined,
  }
  const shown = windows ?? { fiveHour: unreadable, sevenDay: unreadable }
  const meter = (
    id: UsageMeterId,
    word: string,
    label: string,
    window: WindowDisplay,
  ): UsageMeterView =>
    toPlanWindowMeter({ id, word, label }, window, windows !== undefined, planUsage)
  return {
    fiveHour: meter("five-hour", "5時間", "5h", shown.fiveHour),
    sevenDay: meter("seven-day", "7日", "7d", shown.sevenDay),
    models: modelWindowsOf(planUsage.state).map((window) =>
      meter(modelMeterId(window.name), `7日 ${window.name}`, window.name, window),
    ),
  }
}

/** 取れていない枠は棒を塗らず、割合を「—」にする。 */
function toPlanWindowMeter(
  { id, word, label }: { readonly id: UsageMeterId; readonly word: string; readonly label: string },
  window: WindowDisplay,
  readable: boolean,
  planUsage: UsePlanUsageResult,
): UsageMeterView {
  const utilization = window.utilization
  const percentageText =
    utilization === undefined ? PLACEHOLDER : `${String(Math.round(utilization))}%`
  return {
    id,
    word,
    label,
    ariaLabel: readable
      ? `${word} ${percentageText}`
      : planUsage.state.kind === "hibernating"
        ? `${word}は休止中`
        : `${word}は取れていない`,
    percentageText,
    fillWidth: utilization === undefined ? 0 : Math.min(Math.max(utilization, 0), 100),
    compact: { kind: "none" },
    warn: isPlanWindowWarn(window),
    busy: planUsage.fetching,
    source: planUsage.source,
  }
}

/** 目盛りの口の名前。数がある ready だけ割合と量を読む。 */
function contextGaugeLabel(usage: UseContextUsageResult): string {
  if (usage.kind === "pending") {
    return "コンテキスト 取得中"
  }
  if (usage.kind === "unavailable") {
    return "コンテキストは取れていない"
  }
  if (usage.kind === "hibernating") {
    return "コンテキストは休止中"
  }
  return `コンテキスト ${String(usage.percentage)}%（${formatCount(usage.totalTokens)} / ${formatCount(usage.maxTokens)}）`
}
