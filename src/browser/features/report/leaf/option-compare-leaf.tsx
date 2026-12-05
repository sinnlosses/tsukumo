// `OptionCompare`（選択肢の比較）を Markdown に戻さず直接描く。
// 横並びと縦に積む形の切り替えは option-compare-leaf.css が器の幅で決める。
// 見出しの列は横並びでだけ見せる飾りで、観点の名前は値ごとのセルが持つ（横並びでは視覚的にだけ隠す）。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { ReportImageSource } from "../../../../shared/report/report-image-markdown.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { CELL_STATUS_MARKS } from "../../../../shared/report/table-layout.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Divider } from "../../../components/ui/divider/divider.tsx"
import { Surface } from "../../../components/ui/surface/surface.tsx"
import { Text, type TextTone } from "../../../components/ui/text/text.tsx"
import { InlineCodeText } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { PictureImage } from "./picture-leaf.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type OptionComparePart = Extract<A2uiReportComponent, { readonly component: "OptionCompare" }>
type CompareOption = OptionComparePart["options"][number]
type CriterionValue = OptionComparePart["criteria"][number]["values"][number]
type StatusValue = Exclude<CriterionValue, string>

type OptionCell = { readonly criterion: string; readonly value: CriterionValue }

const VERDICT_BADGES = {
  recommend: { label: "推奨", tone: "accent" },
  adopt: { label: "採用", tone: "accent" },
  reject: { label: "不採用", tone: "neutral" },
} as const satisfies Record<
  NonNullable<CompareOption["verdict"]>,
  { label: string; tone: "accent" | "neutral" }
>

const STATUS_SYMBOLS = {
  ok: { symbol: "✓", tone: "state-ok" },
  warn: { symbol: "△", tone: "state-warn" },
  ng: { symbol: "✕", tone: "state-ng" },
} as const satisfies Record<StatusValue["status"], { symbol: string; tone: TextTone }>

export function OptionCompareLeaf(props: {
  readonly part: A2uiReportComponent
  readonly value: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { part, value, imageSource } = props
  if (part.component !== "OptionCompare") {
    return <></>
  }
  const hasPictures = part.options.some((option) => option.picture !== "")
  const rowCount = (hasPictures ? 1 : 0) + 1 + part.criteria.length
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["option-compare"]} data-option-compare={String(part.options.length)}>
        <div
          className={styles["option-compare-grid"]}
          style={{ "--option-compare-rows": rowCount }}
        >
          <div className={styles["option-compare-heads"]} aria-hidden="true">
            {hasPictures && <div />}
            <div className={styles["option-compare-head"]}>
              {!hasPictures && <HeadText text="案" />}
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
  const cells = (
    <>
      {props.hasPictures && (
        <div className={styles["option-compare-cell"]}>
          {option.picture !== "" && (
            <PictureImage imageSource={props.imageSource} path={option.picture} alt={option.name} />
          )}
        </div>
      )}
      <div className={styles["option-compare-cell"]}>
        <div className={styles["option-compare-name"]}>
          <Text element="span" size="inherit" tone={tone} weight="bold" className="">
            <InlineCodeText text={option.name} />
          </Text>
          {option.verdict !== undefined && (
            <Badge tone={VERDICT_BADGES[option.verdict].tone} shape="pill" className="">
              {VERDICT_BADGES[option.verdict].label}
            </Badge>
          )}
        </div>
        {option.summary !== "" && (
          <Text element="span" size="inherit" tone="ink-quiet" weight="inherit" className="">
            <InlineCodeText text={option.summary} />
          </Text>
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
      {option.verdict === "recommend" || option.verdict === "adopt" ? (
        <Surface
          element="div"
          tone="accent"
          space="none"
          radius="lg"
          shadow="none"
          className={styles["option-compare-face"]}
        >
          {cells}
        </Surface>
      ) : (
        <div className={styles["option-compare-face"]}>{cells}</div>
      )}
    </div>
  )
}

function OptionValue(props: {
  readonly value: CriterionValue
  readonly tone: "ink-quiet" | "inherit"
}): ReactElement {
  const { value } = props
  const text = typeof value === "string" ? value : value.text
  return (
    <div className={styles["option-compare-value"]}>
      {typeof value !== "string" && (
        <span role="img" aria-label={CELL_STATUS_MARKS[value.status].label}>
          <Text
            element="span"
            size="inherit"
            tone={STATUS_SYMBOLS[value.status].tone}
            weight="bold"
            className=""
          >
            {STATUS_SYMBOLS[value.status].symbol}
          </Text>
        </span>
      )}
      <Text element="span" size="inherit" tone={props.tone} weight="inherit" className="">
        <InlineCodeText text={text} />
      </Text>
    </div>
  )
}
