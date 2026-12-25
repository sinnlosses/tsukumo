// `Quote`（引用の文と出典の1行）を Markdown に戻さず直接描く。

import { Fragment, type ReactElement, type ReactNode } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Quote } from "../../../components/ui/quote/quote.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { InlineMarkdown } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

export function QuoteLeaf(props: {
  readonly part: A2uiReportPart<"Quote">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const empty = part.text.trim() === ""
  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={empty}>
        {!empty && (
          <div className={styles["quote-block"]}>
            <Quote
              source={
                part.source.trim() === "" ? (
                  ""
                ) : (
                  <>
                    — <InlineMarkdown text={part.source} />
                  </>
                )
              }
            >
              {linesWithBreaks(part.text)}
            </Quote>
          </div>
        )}
      </LeafFold>
    </ReportLeafFrame>
  )
}

/** 原文の改行（`\n`）を `br` で区切って描く。Markdown は改行を空白に変えるので、行ごとに描いて間に `br` を置く。 */
function linesWithBreaks(text: string): ReactNode[] {
  let offset = 0
  return text.split("\n").map((line) => {
    const start = offset
    offset += line.length + 1
    return (
      <Fragment key={start}>
        {start > 0 && <br />}
        <InlineMarkdown text={line} />
      </Fragment>
    )
  })
}
