// `Options`（候補の採否）を Markdown に戻さず直接描く。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { InlineCodeText, InlineMarkdown, noteLeafClassNames } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

type OptionsPart = Extract<A2uiReportComponent, { readonly component: "Options" }>
type Option = OptionsPart["items"][number]

const VERDICTS = {
  adopt: {
    className: noteLeafClassNames.optionAdopt,
    mark: "✓",
    label: "採る",
    tone: "neutral",
  },
  consider: { className: undefined, mark: "◇", label: "検討", tone: "outline-neutral" },
  reject: {
    className: noteLeafClassNames.optionReject,
    mark: "–",
    label: "採らない",
    tone: "neutral",
  },
} as const satisfies Record<
  Option["verdict"],
  {
    className?: string
    mark: string
    label: string
    tone: "neutral" | "outline-neutral"
  }
>

export function OptionsLeaf(props: {
  readonly part: A2uiReportPart<"Options">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <ReportLeafFrame value={value} title={part.title} fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        {/* `p > strong` は本文の強調の地が付くので、題は字の部品で太くする。 */}
        {part.title.trim() !== "" && (
          <Text element="p" size="inherit" tone="ink" weight="bold" className="">
            <InlineMarkdown text={part.title} />
          </Text>
        )}
        <div className={noteLeafClassNames.options}>
          {part.items.map((item, index) => (
            <OptionRow key={`${String(index)}:${item.name}`} item={item} />
          ))}
        </div>
      </LeafFold>
    </ReportLeafFrame>
  )
}

function OptionRow(props: { readonly item: Option }): ReactElement {
  const { name, verdict, reason } = props.item
  const { className, mark, label, tone } = VERDICTS[verdict]
  return (
    <div className={clsx(noteLeafClassNames.option, className)}>
      <span>
        {verdict === "adopt" ? (
          <span className={noteLeafClassNames.optionAdoptMark}>
            <span aria-hidden="true">{mark}</span>
            {label}
          </span>
        ) : (
          <Badge tone={tone} className={styles["verdict-badge"]}>
            <span aria-hidden="true">{mark}</span>
            {label}
          </Badge>
        )}
      </span>
      <span className={noteLeafClassNames.optionBody}>
        <span className={noteLeafClassNames.optionName}>
          <InlineCodeText text={name} />
        </span>
        {reason !== "" && (
          <>
            {" "}
            <span className={noteLeafClassNames.optionReason}>
              <InlineCodeText text={reason} />
            </span>
          </>
        )}
      </span>
    </div>
  )
}
