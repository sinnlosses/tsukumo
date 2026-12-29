// `OptionCompare`（選択肢の比較）を Markdown に戻さず直接描く。
// 横並びと縦に積む形の切り替えは option-compare-leaf.css が器の幅で決める。
// 見出しの列は横並びでだけ見せる飾りで、観点の名前は値ごとのセルが持つ（横並びでは視覚的にだけ隠す）。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Divider } from "../../../components/ui/divider/divider.tsx"
import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { ReportImageSource } from "../../../domain/report/report-image-source.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { CELL_STATUS_MARKS } from "../domain/table-layout.ts"
import { InlineCodeText } from "../markdown.tsx"
import { ChoiceBadge } from "./choice-badge.tsx"
import styles from "./leaf.module.css"
import { PictureImage } from "./picture-leaf.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type OptionComparePart = Extract<A2uiReportComponent, { readonly component: "OptionCompare" }>
type CompareOption = OptionComparePart["options"][number]
type CriterionValue = OptionComparePart["criteria"][number]["values"][number]

type OptionCell = { readonly criterion: string; readonly value: CriterionValue }

const UNRECORDED_VALUE = "評価の記録なし"

/** 横並びで案の見出しが取る行の数（札・名前・要旨）。`option-compare-intro` の `span` と同じ数にする。 */
const INTRO_ROW_COUNT = 3

export function OptionCompareLeaf(props: {
  readonly part: A2uiReportPart<"OptionCompare">
  readonly value: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { part, value, imageSource } = props
  const hasPictures = part.options.some((option) => option.picture !== "")
  const rowCount = (hasPictures ? 1 : 0) + INTRO_ROW_COUNT + part.criteria.length
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["option-compare"]} data-option-compare={String(part.options.length)}>
        <div
          className={styles["option-compare-grid"]}
          style={{ "--option-compare-rows": rowCount }}
        >
          <div className={styles["option-compare-heads"]} aria-hidden="true">
            {hasPictures && <div />}
            <div className={clsx(styles["option-compare-head"], styles["option-compare-intro"])}>
              {!hasPictures && (
                <div className={styles["option-compare-name"]}>
                  <HeadText text="案" />
                </div>
              )}
            </div>
            {part.criteria.map((criterion, row) => (
              <div key={`${String(row)}:${criterion.name}`}>
                <Divider tone="soft" orientation="horizontal" className="" />
                <div className={styles["option-compare-head"]}>
                  <HeadText text={criterion.name} />
                </div>
              </div>
            ))}
          </div>
          {part.options.map((option, column) => (
            <OptionColumn
              key={`${String(column)}:${option.name}`}
              option={option}
              cells={part.criteria.map((criterion) => ({
                criterion: criterion.name,
                value: criterion.values[column] ?? "",
              }))}
              hasPictures={hasPictures}
              imageSource={imageSource}
            />
          ))}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

function HeadText(props: { readonly text: string }): ReactElement {
  return (
    <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
      <InlineCodeText text={props.text} />
    </Text>
  )
}

function OptionColumn(props: {
  readonly option: CompareOption
  readonly cells: readonly OptionCell[]
  readonly hasPictures: boolean
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { option } = props
  const tone = option.verdict === "reject" ? "ink-quiet" : "inherit"
  const chosen = option.verdict === "recommend" || option.verdict === "adopt"
  const cells = (
    <>
      {props.hasPictures && (
        <div className={clsx(styles["option-compare-cell"], styles["option-compare-picture"])}>
          {option.picture !== "" && (
            <PictureImage imageSource={props.imageSource} path={option.picture} alt={option.name} />
          )}
        </div>
      )}
      <div className={clsx(styles["option-compare-cell"], styles["option-compare-intro"])}>
        {(option.verdict === "recommend" || option.verdict === "adopt") && (
          <div className={styles["option-compare-verdict"]}>
            <ChoiceBadge choice={option.verdict} />
          </div>
        )}
        {option.verdict === "reject" && (
          <div className={styles["option-compare-verdict"]}>
            <Badge tone="neutral" className="">
              不採用
            </Badge>
          </div>
        )}
        <div className={styles["option-compare-name"]}>
          <Text element="span" size="inherit" tone={tone} weight="bold" className="">
            <InlineCodeText text={option.name} />
          </Text>
        </div>
        {option.summary !== "" && (
          <div className={styles["option-compare-summary"]}>
            <Text element="span" size="inherit" tone="ink-quiet" weight="inherit" className="">
              <InlineCodeText text={option.summary} />
            </Text>
          </div>
        )}
      </div>
      {props.cells.map((cell, row) => (
        <div key={`${String(row)}:${cell.criterion}`} data-option-row={String(row)}>
          <Divider tone="soft" orientation="horizontal" className="" />
          <div className={styles["option-compare-cell"]}>
            <div className={styles["option-compare-criterion"]}>
              <HeadText text={cell.criterion} />
            </div>
            <OptionValue value={cell.value} tone={tone} />
          </div>
        </div>
      ))}
    </>
  )
  return (
    <div
      role="group"
      aria-label={plainInline(option.name)}
      className={styles["option-compare-option"]}
    >
      <div
        className={clsx(
          styles["option-compare-face"],
          chosen && styles["option-compare-face-chosen"],
        )}
      >
        {cells}
      </div>
    </div>
  )
}

function OptionValue(props: {
  readonly value: CriterionValue
  readonly tone: "ink-quiet" | "inherit"
}): ReactElement {
  const { value } = props
  if (value === "") {
    return (
      <div className={styles["option-compare-value"]}>
        <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
          {UNRECORDED_VALUE}
        </Text>
      </div>
    )
  }
  const text = typeof value === "string" ? value : value.text
  return (
    <div className={styles["option-compare-value"]}>
      {typeof value !== "string" && (
        <span className={styles["status-icon-slot"]}>
          <StatusIcon status={value.status} label={CELL_STATUS_MARKS[value.status].label} />
        </span>
      )}
      <Text element="span" size="inherit" tone={props.tone} weight="inherit" className="">
        <InlineCodeText text={text} />
      </Text>
    </div>
  )
}
