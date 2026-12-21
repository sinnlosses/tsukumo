// `Claims`（確度つきの主張の並び）を Markdown に戻さず直接描く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  claimsInCertaintyOrder,
  hasClaimQuestion,
} from "../../../../shared/report/report-block-prose.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import { InlineMarkdown, textLeafClassNames } from "../markdown.tsx"
import notationStyles from "../renderer/report-notation.module.css"
import { CertaintyBadge } from "./certainty-badge.tsx"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

type ClaimsPart = Extract<A2uiReportComponent, { readonly component: "Claims" }>

export function ClaimsLeaf(props: {
  readonly part: A2uiReportPart<"Claims">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        <div className={textLeafClassNames.claims}>
          {claimsInCertaintyOrder(part.items).map((item, index) => (
            <ClaimRow key={`${String(index)}:${item.claim}`} item={item} />
          ))}
        </div>
      </LeafFold>
    </ReportLeafFrame>
  )
}

function ClaimRow(props: { readonly item: ClaimsPart["items"][number] }): ReactElement {
  const { item } = props
  const { claim, certainty, basis, howToVerify, question, source } = item
  const asked = hasClaimQuestion(item)
  return (
    <div className={textLeafClassNames.claim}>
      <p>
        <span className={textLeafClassNames.claimCertainty}>
          <CertaintyBadge certainty={certainty} />
        </span>
        {asked && (
          <span className={textLeafClassNames.claimQuestion}>
            <InlineMarkdown text={question} />
          </span>
        )}
        <span className={textLeafClassNames.claimText}>
          <InlineMarkdown text={claim} />
        </span>
        {asked && source.trim() !== "" && (
          <span className={textLeafClassNames.claimSource}>
            <InlineMarkdown text={source} />
          </span>
        )}
        <ClaimField place="basis" name="根拠" text={basis} />
        {!asked && <ClaimField place="basis" name="出どころ" text={source} />}
        <ClaimField place="how" name="確かめ方" text={howToVerify} />
      </p>
    </div>
  )
}

function ClaimField(props: {
  readonly place: "basis" | "how"
  readonly name: string
  readonly text: string
}): ReactElement {
  if (props.text.trim() === "") {
    return <></>
  }
  const body = (
    <>
      <span className={textLeafClassNames.claimField}>{props.name}</span>{" "}
      <InlineMarkdown text={props.text} />
    </>
  )
  return props.place === "how" ? (
    <Text
      element="span"
      size="label"
      tone="ink-soft"
      weight="inherit"
      className={notationStyles["report-claim-how"]}
    >
      {body}
    </Text>
  ) : (
    <Text
      element="span"
      size="label"
      tone="ink-soft"
      weight="inherit"
      className={notationStyles["report-claim-basis"]}
    >
      {body}
    </Text>
  )
}
