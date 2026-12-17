// `Decisions`（決定の一覧）を Markdown に戻さず直接描く。
// 印を論点の横へ折り返す形と 3 列に揃える形の切り替えは decisions-leaf.css が器の幅で決める。

import { Fragment, type ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Divider } from "../../../components/ui/divider/divider.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { InlineCodeText } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type DecisionsPart = Extract<A2uiReportComponent, { readonly component: "Decisions" }>
type DecisionItem = DecisionsPart["items"][number]

const DECIDER_BADGES = {
  user: { label: "利用者が決定", tone: "accent" },
  delegated: { label: "委任を受けて書き手が選択", tone: "neutral" },
  writer: { label: "書き手が選択・未確認", tone: "neutral" },
} as const satisfies Record<DecisionItem["by"], { label: string; tone: "accent" | "neutral" }>

const UNRECORDED_REASON = "理由の記録なし"

export function DecisionsLeaf(props: {
  readonly part: A2uiReportPart<"Decisions">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["decisions"]}>
        <div role="list" className={styles["decisions-list"]}>
          {part.items.map((item, index) => (
            <DecisionRow key={`${String(index)}:${item.topic}`} item={item} ruled={index > 0} />
          ))}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

function DecisionRow(props: {
  readonly item: DecisionItem
  readonly ruled: boolean
}): ReactElement {
  const { item } = props
  const badge = DECIDER_BADGES[item.by]
  const unrecorded = item.reason === "" && item.rejected.length > 0
  return (
    <div role="listitem" className={styles["decisions-row"]}>
      {props.ruled && (
        <Divider tone="soft" orientation="horizontal" className={styles["decisions-rule"]} />
      )}
      <div className={styles["decisions-content"]}>
        <div className={styles["decisions-topic"]}>
          <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
            <InlineCodeText text={item.topic} />
          </Text>
        </div>
        <div className={styles["decisions-body"]}>
          <Text element="p" size="inherit" tone="ink" weight="bold" className="">
            <InlineCodeText text={item.decision} />
          </Text>
          {item.reason !== "" && (
            <Text element="p" size="inherit" tone="inherit" weight="inherit" className="">
              <InlineCodeText text={item.reason} />
            </Text>
          )}
          {unrecorded && (
            <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
              {UNRECORDED_REASON}
            </Text>
          )}
          {item.rejected.length > 0 && (
            <div className={styles["decisions-rejected"]}>
              <Text element="span" size="label" tone="ink-quiet" weight="semibold" className="">
                不採用
              </Text>
              <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
                {item.rejected.map((rejected, index) => (
                  <Fragment key={`${String(index)}:${rejected.name}`}>
                    {index > 0 && "／"}
                    <InlineCodeText text={`${rejected.name}（${rejected.reason}）`} />
                  </Fragment>
                ))}
              </Text>
            </div>
          )}
        </div>
        <Badge tone={badge.tone} className={styles["decisions-by"]}>
          {badge.label}
        </Badge>
      </div>
    </div>
  )
}
