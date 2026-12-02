// 狭い画面の頭の使用量のカードのロジック。
// コンテキストとプラン使用量を引き出しの「使用量」のタブと同じ合図で取り（同じ cache に相乗りする）、
// いちばん逼迫している枠の割合と、押すと引き出しを「使用量」のタブで開く呼び先に畳む。
// 取り直しのあいだはカードに `aria-busy` を立てる（E2E の「DOM が落ち着くまで待つ」判定が見る）。

import { useContextUsage } from "../../../../domain/context-usage.ts"
import { useNavDrawer } from "../../../../stores/nav-drawer.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import { tightestUsageOf } from "../domain/tightest-usage.ts"
import { usePlanUsage } from "./use-plan-usage.ts"

const PLACEHOLDER = "—"

const OPEN_HINT = "押すと使用量を開く"

export type UsageCardView = {
  readonly percentageText: string
  /** 弧を塗る割合（0〜100）。読める枠が無いときは 0。 */
  readonly arc: number
  readonly warn: boolean
  readonly ariaLabel: string
  readonly busy: boolean
  readonly onOpen: () => void
}

export function useUsageCard(): UsageCardView {
  const finishedTurnCount = useSession((session) => session.state.finishedTurnCount)
  const contextUsage = useContextUsage(rpc.contextUsage.report, finishedTurnCount)
  const planUsage = usePlanUsage(finishedTurnCount)
  const openDrawer = useNavDrawer((state) => state.openDrawer)
  const selectTab = useNavDrawer((state) => state.selectTab)
  const busy = contextUsage.kind === "pending" || planUsage.fetching
  const tightest = tightestUsageOf(contextUsage, planUsage.state)
  const onOpen = (): void => {
    selectTab("usage")
    openDrawer()
  }

  if (tightest.kind === "none") {
    return {
      percentageText: PLACEHOLDER,
      arc: 0,
      warn: false,
      ariaLabel: busy ? `使用量 取得中。${OPEN_HINT}` : `使用量は取れていない。${OPEN_HINT}`,
      busy,
      onOpen,
    }
  }
  const percentageText = `${String(Math.round(tightest.percentage))}%`
  return {
    percentageText,
    arc: Math.min(Math.max(tightest.percentage, 0), 100),
    warn: tightest.warn,
    ariaLabel: `使用量 ${tightest.word} ${percentageText}。${OPEN_HINT}`,
    busy,
    onOpen,
  }
}
