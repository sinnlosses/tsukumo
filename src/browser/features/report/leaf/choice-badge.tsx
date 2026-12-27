// 推しと決まった案の札。

import type { ReactElement } from "react"

import { Badge } from "../../../components/ui/badge/badge.tsx"
import styles from "./leaf.module.css"

export const CHOICE_BADGES = {
  recommend: { mark: "", label: "おすすめ", tone: "outline-emphasis" },
  adopt: { mark: "✓", label: "採用", tone: "emphasis" },
} as const satisfies Record<string, { mark: string; label: string; tone: string }>

export function ChoiceBadge(props: { readonly choice: keyof typeof CHOICE_BADGES }): ReactElement {
  const { mark, label, tone } = CHOICE_BADGES[props.choice]
  return (
    <Badge tone={tone} className="">
      {mark !== "" && (
        <span className={styles["choice-badge-mark"]} aria-hidden="true">
          {mark}
        </span>
      )}
      {label}
    </Badge>
  )
}
