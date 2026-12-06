// `HaltPoint`（停止の状況）を Markdown に戻さず直接描く。
// 残したものと戻したものを狭い器で縦に積む切り替えは halt-point-leaf.css が決める。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import {
  MetadataList,
  MetadataListItem,
} from "../../../components/ui/metadata-list/metadata-list.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { InlineMarkdown } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

export function HaltPointLeaf(props: {
  readonly part: A2uiReportComponent
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  if (part.component !== "HaltPoint") {
    return <></>
  }
  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        <div className={styles["halt-point"]}>
          <MetadataList>
            <MetadataListItem label="停止位置">
              <Text element="p" size="inherit" tone="ink" weight="bold" className="">
                <InlineMarkdown text={part.stoppedAt} />
              </Text>
            </MetadataListItem>
            <MetadataListItem label="原因">
              <Text element="p" size="inherit" tone="ink" weight="inherit" className="">
                <InlineMarkdown text={part.cause} />
              </Text>
              <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
                <InlineMarkdown text={part.evidence} />
              </Text>
            </MetadataListItem>
            <MetadataListItem label="現在の状態">
              <div className={styles["halt-point-state"]}>
                <StateItems heading="残したもの" items={part.kept} />
                <StateItems heading="戻したもの" items={part.reverted} />
              </div>
            </MetadataListItem>
            <MetadataListItem label="再開の条件">
              <Text element="p" size="inherit" tone="ink" weight="inherit" className="">
                <InlineMarkdown text={part.needs} />
              </Text>
            </MetadataListItem>
          </MetadataList>
        </div>
      </LeafFold>
    </ReportLeafFrame>
  )
}

function StateItems(props: {
  readonly heading: string
  readonly items: readonly string[]
}): ReactElement {
  return (
    <div>
      <Text element="p" size="label" tone="ink-quiet" weight="semibold" className="">
        {props.heading}
      </Text>
      {props.items.length === 0 && (
        <Text element="p" size="inherit" tone="ink-quiet" weight="inherit" className="">
          なし
        </Text>
      )}
      {props.items.length > 0 && (
        <ul className={styles["halt-point-items"]}>
          {props.items.map((item, index) => (
            <li key={`${String(index)}:${item}`}>
              <Text element="span" size="inherit" tone="ink-soft" weight="inherit" className="">
                <InlineMarkdown text={item} />
              </Text>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
