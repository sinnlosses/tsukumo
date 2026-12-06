// 確度の 3 値（確定・推測・未確認）を記号つきの札で描く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { textLeafClassNames } from "../markdown.tsx"
import styles from "./leaf.module.css"

export type Certainty = Extract<
  A2uiReportComponent,
  { readonly component: "Claims" }
>["items"][number]["certainty"]

const CERTAINTIES = {
  confirmed: { mark: "✓", label: "確定", tone: "ok" },
  inferred: { mark: "〜", label: "推測", tone: "warn" },
  unverified: { mark: "？", label: "未確認", tone: "neutral" },
} as const satisfies Record<Certainty, { mark: string; label: string; tone: string }>

export function CertaintyBadge(props: { readonly certainty: Certainty }): ReactElement {
  const { mark, label, tone } = CERTAINTIES[props.certainty]
  return (
    <Badge tone={tone} shape="square" className={styles["verdict-badge"]}>
      <span className={textLeafClassNames.claimMark} aria-hidden="true">
        {mark}
      </span>
      {label}
    </Badge>
  )
}
