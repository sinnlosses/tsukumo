// `Claims`（確度つきの主張の並び）を Markdown に戻さず直接描く。

import type { ReactElement, ReactNode } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  claimsInCertaintyOrder,
  hasClaimQuestion,
} from "../../../../shared/report/report-block-prose.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { InlineMarkdown, textLeafClassNames } from "../markdown.tsx"
import { CodeSpan } from "../renderer/report-code.tsx"
import notationStyles from "../renderer/report-notation.module.css"
import { repositoryFileTarget, useRepositoryFileLink } from "../repository-link.tsx"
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
            <ClaimSource text={source} />
          </span>
        )}
        <ClaimField place="basis" name="根拠" body={<InlineMarkdown text={basis} />} text={basis} />
        {!asked && (
          <ClaimField
            place="basis"
            name="出どころ"
            body={<ClaimSource text={source} />}
            text={source}
          />
        )}
        <ClaimField
          place="how"
          name="確かめ方"
          body={<InlineMarkdown text={howToVerify} />}
          text={howToVerify}
        />
      </p>
    </div>
  )
}

/** 出どころの字。全体が git 管理下のパス（行番号つきも）なら、inline code と同じ押せる札にする。 */
function ClaimSource(props: { readonly text: string }): ReactElement {
  const { files } = useRepositoryFileLink()
  const path = props.text.trim()
  return repositoryFileTarget(path, files) === undefined ? (
    <InlineMarkdown text={props.text} />
  ) : (
    <CodeSpan text={path} path={path} checksSwatch={false} className={undefined} attributes={{}}>
      {path}
    </CodeSpan>
  )
}

function ClaimField(props: {
  readonly place: "basis" | "how"
  readonly name: string
  /** 空なら欄ごと出さない判定に使う字。 */
  readonly text: string
  readonly body: ReactNode
}): ReactElement {
  if (props.text.trim() === "") {
    return <></>
  }
  const body = (
    <>
      <span className={textLeafClassNames.claimField}>{props.name}</span> {props.body}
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
