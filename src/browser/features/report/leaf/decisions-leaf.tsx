// `Decisions`（決定の一覧）を、論点・採った案・理由と退けた案・決定 の4列の罫線の表として直接描く。
// 4列に並べるか項目ごとに積むかは decisions-leaf.css が器の幅で決める。どちらの幅でも支援技術には表の役で見せる。

import clsx from "clsx"
import type { ReactElement } from "react"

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

const COLUMN_HEADERS = ["論点", "採った案", "理由・退けた案", "決定"] as const

const DECIDER_BADGES = {
  user: { label: "利用者", tone: "accent" },
  delegated: { label: "委任", tone: "neutral" },
  writer: { label: "書き手", tone: "neutral" },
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
        <div role="table" className={styles["decisions-table"]}>
          <div role="row" className={clsx(styles["decisions-row"], styles["decisions-head"])}>
            {COLUMN_HEADERS.map((header) => (
              <div key={header} role="columnheader">
                <Text element="span" size="label" tone="ink-quiet" weight="semibold" className="">
                  {header}
                </Text>
              </div>
            ))}
            <DecisionsRule />
          </div>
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
  const unrecorded = item.reason === "" && item.rejected.length > 0 && item.by !== "user"
  return (
    <div role="row" className={clsx(styles["decisions-row"], styles["decisions-item"])}>
      {props.ruled && <DecisionsRule />}
      <div role="cell" className={styles["decisions-topic"]}>
        <Text element="span" size="inherit" tone="ink-soft" weight="inherit" className="">
          <InlineCodeText text={item.topic} />
        </Text>
      </div>
      <div role="cell" className={styles["decisions-adopted"]}>
        {item.adopted.mark !== "" && (
          <>
            <Text
              element="span"
              size="inherit"
              tone="accent"
              weight="bold"
              className={styles["decisions-mark"]}
            >
              {item.adopted.mark}
            </Text>{" "}
          </>
        )}
        <Text element="span" size="inherit" tone="ink" weight="bold" className="">
          <InlineCodeText text={item.adopted.name} />
        </Text>
      </div>
      <div role="cell" className={styles["decisions-reason"]}>
        {item.reason !== "" && (
          <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
            <InlineCodeText text={item.reason} />
          </Text>
        )}
        {unrecorded && (
          <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
            {UNRECORDED_REASON}
          </Text>
        )}
        {item.rejected.length > 0 && <RejectedOptions rejected={item.rejected} />}
      </div>
      <div role="cell" className={styles["decisions-by"]}>
        <Badge tone={badge.tone} className="">
          {badge.label}
        </Badge>
      </div>
    </div>
  )
}

function RejectedOptions(props: { readonly rejected: DecisionItem["rejected"] }): ReactElement {
  const marked = props.rejected.some((option) => option.mark !== "")
  return (
    <ul
      role="list"
      aria-label="退けた案"
      className={clsx(styles["decisions-rejected"], marked && styles["decisions-rejected-marked"])}
    >
      {props.rejected.map((option, index) => (
        <li key={`${String(index)}:${option.name}`}>
          {marked && (
            <Text
              element="span"
              size="label"
              tone="ink-quiet"
              weight="inherit"
              className={styles["decisions-mark"]}
            >
              {option.mark !== "" && <s>{option.mark}</s>}
            </Text>
          )}
          <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
            {option.mark === "" ? (
              <s>
                <InlineCodeText text={option.name} />
              </s>
            ) : (
              <InlineCodeText text={option.name} />
            )}
            {" — "}
            <InlineCodeText text={option.reason} />
          </Text>
        </li>
      ))}
    </ul>
  )
}

/** `Divider` はいつも separator の役を持つので、読み上げから外して表と行の子を行とセルだけにする。 */
function DecisionsRule(): ReactElement {
  return (
    <div aria-hidden="true" className={styles["decisions-rule"]}>
      <Divider tone="soft" orientation="horizontal" className="" />
    </div>
  )
}
