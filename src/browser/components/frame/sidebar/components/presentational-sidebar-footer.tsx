// サイドバーの下端の帯。コンテキスト・5時間・7日と、モデルごとの7日（サーバが知らせた分）を1行に並べ、入らなければ折る。
// どれもボタンで、押すと帯の上に詳しい面（いまのコンテキストのカードとプラン使用量のカード）が開き、押した目盛りに当たる札を示す。
// 開いたまま別の目盛りを押すと面はその目盛りの札へ替わり、同じ目盛りを押すと閉じる。

import type { ReactElement } from "react"

import { Surface } from "../../../ui/surface/surface.tsx"
import type { SidebarFooterView } from "../hooks/use-sidebar-footer.ts"
import { ContextUsageRow } from "./context-usage-row.tsx"
import { PlanUsageRow } from "./plan-usage-row.tsx"
import styles from "./sidebar-footer.module.css"
import { UsageMeter } from "./usage-meter.tsx"

const DETAIL_LABEL = "使用量の詳しい面"

/** props はここだけ分解して受ける（`ref` を `props.ref` の形で描画中に読むと `react(refs)` が落ちるため）。 */
export function PresentationalSidebarFooter({
  ref,
  panel,
  detailId,
  onToggle,
  contextUsage,
  planUsage,
  contextGauge,
  planGauge,
}: SidebarFooterView): ReactElement {
  return (
    <div className={styles["sidebar-footer"]} ref={ref}>
      <div className={styles["sidebar-footer-usage"]}>
        {[contextGauge, planGauge.fiveHour, planGauge.sevenDay, ...planGauge.models].map(
          (meter) => (
            <UsageMeter
              key={meter.id}
              meter={meter}
              expanded={panel.kind === "open" && panel.meter === meter.id}
              detailId={detailId}
              onToggle={onToggle}
            />
          ),
        )}
      </div>
      {panel.kind === "open" && (
        <Surface
          element="div"
          tone="ground"
          space="none"
          radius="lg"
          shadow="none"
          className={styles["sidebar-footer-detail"]}
        >
          <div
            id={detailId}
            className={styles["sidebar-footer-detail-body"]}
            role="region"
            aria-label={DETAIL_LABEL}
          >
            <ContextUsageRow usage={contextUsage} currentMeter={panel.meter} />
            <PlanUsageRow planUsage={planUsage} currentMeter={panel.meter} />
          </div>
        </Surface>
      )}
    </div>
  )
}
