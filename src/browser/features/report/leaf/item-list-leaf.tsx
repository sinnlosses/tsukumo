// `ItemList`（箇条・番号・チェック・流れ・カード・名前つきの並び）を Markdown に戻さず直接描く。

import { type ReactElement, type ReactNode, useRef } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { CircleCheckIcon, CircleIcon } from "../../../components/ui/icon/icon.tsx"
import { List, ListItem } from "../../../components/ui/list/list.tsx"
import { Step, Stepper } from "../../../components/ui/stepper/stepper.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { flowFitsRow } from "../domain/flow-row-fit.ts"
import { useStepRowFit } from "../hooks/use-step-row-fit.ts"
import { FoldedList, InlineCodeText, InlineMarkdown, textLeafClassNames } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

type ItemListPart = Extract<A2uiReportComponent, { readonly component: "ItemList" }>
type Item = ItemListPart["items"][number]

export function ItemListLeaf(props: {
  readonly part: A2uiReportPart<"ItemList">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        <ItemListBody part={part} />
      </LeafFold>
    </ReportLeafFrame>
  )
}

function ItemListBody(props: { readonly part: ItemListPart }): ReactElement {
  const { style, items } = props.part
  switch (style) {
    case "flow":
      return <FlowList items={items} />
    case "cards":
      return <CardList items={items} />
    case "bullet":
    case "ordered":
    case "check":
      return <PlainList style={style} items={items} />
  }
}

function PlainList(props: {
  readonly style: "bullet" | "ordered" | "check"
  readonly items: readonly Item[]
}): ReactElement {
  const entries = props.items.map((item, index) => (
    <ListItem
      key={`${String(index)}:${item.text}`}
      mark={
        props.style === "check" ? (
          <CheckMark done={item.done} />
        ) : props.style === "bullet" ? (
          <BulletMark />
        ) : undefined
      }
      label={
        item.label.trim() !== "" ? (
          <>
            <strong className={styles["item-name"]}>
              <InlineMarkdown text={item.label} />
            </strong>
            <InlineMarkdown text={item.text} />
          </>
        ) : (
          <InlineMarkdown text={item.text} />
        )
      }
    />
  ))
  const numbered = props.style === "ordered"
  if (props.style === "check") {
    return (
      <List hasDividers={false} numbered={false} textSize="standard">
        {entries}
      </List>
    )
  }
  return (
    <FoldedList
      renderList={(shown: ReactNode) => (
        <List hasDividers={false} numbered={numbered} textSize="standard">
          {shown}
        </List>
      )}
    >
      {entries}
    </FoldedList>
  )
}

function BulletMark(): ReactElement {
  return <span aria-hidden="true">•</span>
}

function CheckMark(props: { readonly done?: boolean }): ReactElement {
  if (props.done === undefined) {
    return <BulletMark />
  }
  return props.done ? (
    <span className={styles["check-mark-done"]}>
      <CircleCheckIcon />
    </span>
  ) : (
    <span className={styles["check-mark-open"]}>
      <CircleIcon />
    </span>
  )
}

function FlowList(props: { readonly items: readonly Item[] }): ReactElement {
  const rowRef = useRef<HTMLDivElement>(null)
  // 横の並びは器が狭いと Astryx が畳んで中身を描かないので、収まらない幅では縦に並べる。
  const fitsRow = useStepRowFit(rowRef, props.items.length)
  return (
    <div ref={rowRef} data-report-flow>
      <Stepper
        progress={{ kind: "sequence" }}
        label="流れ"
        density="balanced"
        textSize="standard"
        orientation={fitsRow && flowFitsRow(props.items) ? "horizontal" : "vertical"}
      >
        {props.items.map((item, index) => (
          <Step
            key={`${String(index)}:${item.text}`}
            step={index}
            label=""
            alwaysNumbered
            end={<FlowStepBody item={item} number={index + 1} />}
          />
        ))}
      </Stepper>
    </div>
  )
}

/**
 * 番号の丸と同じ行に置くフェーズの中身。Astryx の題は字だけで折り返さないので、名前も本文もここに置く。
 * 名前がフェーズの番号そのままのときは、丸と二重になるので出さない。
 */
function FlowStepBody(props: { readonly item: Item; readonly number: number }): ReactElement {
  const { item } = props
  const name = item.label.trim()
  return (
    <span className={styles["flow-body"]}>
      {name !== "" && name !== String(props.number) && (
        <strong className={styles["item-name"]}>
          <InlineCodeText text={item.label} />
        </strong>
      )}
      <InlineCodeText text={item.text} />
      {item.branch.trim() !== "" && (
        <>
          {" "}
          <Badge tone={item.branchTone} className={styles["flow-branch"]}>
            <InlineCodeText text={item.branch} />
          </Badge>
        </>
      )}
      {item.source.trim() !== "" && (
        <span className={styles["flow-source"]}>
          <InlineCodeText text={item.source} />
        </span>
      )}
    </span>
  )
}

function CardList(props: { readonly items: readonly Item[] }): ReactElement {
  return (
    <div className={textLeafClassNames.cards}>
      {props.items.map((item, index) => (
        <div key={`${String(index)}:${item.label}`} className={textLeafClassNames.card}>
          {/* 札の無い項目に空の段落を置くと、本文の上に段落の間の分が余る。 */}
          {item.label.trim() !== "" && (
            <p>
              <strong>
                <InlineMarkdown text={item.label} />
              </strong>
            </p>
          )}
          <p>
            <InlineMarkdown text={item.text} />
          </p>
        </div>
      ))}
    </div>
  )
}
