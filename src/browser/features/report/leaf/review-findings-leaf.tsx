// `ReviewFindings`（レビューの指摘）を Markdown に戻さず直接描く。
// 頭の件数と割合・群の見出し・見送りは `items` と `dismissed` から数え、書き手は件数を書かない。
// 指摘のカードの中の並びと狭い幅の折り返しは review-findings-leaf.css が決める。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { CodeBlock } from "../../../components/ui/code-block/code-block.tsx"
import { Divider } from "../../../components/ui/divider/divider.tsx"
import { ShareBar } from "../../../components/ui/share-bar/share-bar.tsx"
import { Surface } from "../../../components/ui/surface/surface.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { InlineCodeText, InlineMarkdown } from "../markdown.tsx"
import { CodeSpan } from "../renderer/report-code.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type ReviewFindingsPart = Extract<A2uiReportComponent, { readonly component: "ReviewFindings" }>
type Finding = ReviewFindingsPart["items"][number]
type Dismissed = ReviewFindingsPart["dismissed"][number]
type Severity = Finding["severity"]

const SEVERITY_VIEWS = {
  major: { label: "重大", tone: "ng" },
  minor: { label: "軽微", tone: "warn" },
} as const satisfies Record<Severity, { label: string; tone: "ng" | "warn" }>

const STATE_VIEWS = {
  open: { label: "未対応", tone: "neutral" },
  fixed: { label: "直した", tone: "ok" },
} as const satisfies Record<Finding["state"], { label: string; tone: "neutral" | "ok" }>

const DISMISSED_LABEL = "見送り"

type ReviewCounts = Readonly<Record<Severity | "dismissed", number>>

type FindingsGroup = {
  readonly severity: Severity
  readonly findings: readonly Finding[]
}

const SEVERITY_ORDER = ["major", "minor"] as const satisfies readonly Severity[]

export function ReviewFindingsLeaf(props: {
  readonly part: A2uiReportPart<"ReviewFindings">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const counts = countsOf(part)
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["review-findings"]}>
        <CountHead counts={counts} />
        {findingsGroupsOf(part.items).map((group) => (
          <div
            key={group.severity}
            role="group"
            aria-label={`${SEVERITY_VIEWS[group.severity].label} ${String(group.findings.length)} 件`}
            className={styles["review-findings-group"]}
          >
            <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
              {SEVERITY_VIEWS[group.severity].label} {group.findings.length} 件
            </Text>
            <div role="list" className={styles["review-findings-list"]}>
              {group.findings.map((finding, index) => (
                <FindingCard key={`${String(index)}:${finding.title}`} finding={finding} />
              ))}
            </div>
          </div>
        ))}
        {part.dismissed.length > 0 && (
          <div
            role="group"
            aria-label={DISMISSED_LABEL}
            className={styles["review-findings-group"]}
          >
            <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
              {DISMISSED_LABEL}
            </Text>
            <div role="list" className={styles["review-findings-list"]}>
              {part.dismissed.map((item, index) => (
                <DismissedRow key={`${String(index)}:${item.title}`} item={item} />
              ))}
            </div>
          </div>
        )}
      </div>
    </FoldedLeafFrame>
  )
}

/** 重大・軽微の順に群を作る（群の中は書いた順）。空の群は作らない。 */
function findingsGroupsOf(findings: readonly Finding[]): readonly FindingsGroup[] {
  return SEVERITY_ORDER.map((severity) => ({
    severity,
    findings: findings.filter((finding) => finding.severity === severity),
  })).filter((group) => group.findings.length > 0)
}

function countsOf(part: ReviewFindingsPart): ReviewCounts {
  const countOf = (severity: Severity) =>
    part.items.filter((item) => item.severity === severity).length
  return { major: countOf("major"), minor: countOf("minor"), dismissed: part.dismissed.length }
}

function CountHead(props: { readonly counts: ReviewCounts }): ReactElement {
  const { counts } = props
  return (
    <div className={styles["review-findings-head"]}>
      <div className={styles["review-findings-badges"]}>
        {counts.major > 0 && (
          <Badge tone={SEVERITY_VIEWS.major.tone} className="">
            {SEVERITY_VIEWS.major.label} {counts.major}
          </Badge>
        )}
        {counts.minor > 0 && (
          <Badge tone={SEVERITY_VIEWS.minor.tone} className="">
            {SEVERITY_VIEWS.minor.label} {counts.minor}
          </Badge>
        )}
        {counts.dismissed > 0 && (
          <Badge tone="neutral" className="">
            {DISMISSED_LABEL} {counts.dismissed}
          </Badge>
        )}
      </div>
      <ShareBar
        segments={[
          { tone: SEVERITY_VIEWS.major.tone, count: counts.major },
          { tone: SEVERITY_VIEWS.minor.tone, count: counts.minor },
          { tone: "neutral", count: counts.dismissed },
        ]}
        label={`重大 ${String(counts.major)} 件・軽微 ${String(counts.minor)} 件・${DISMISSED_LABEL} ${String(counts.dismissed)} 件の割合`}
        className=""
      />
    </div>
  )
}

function FindingCard(props: { readonly finding: Finding }): ReactElement {
  const { finding } = props
  const severity = SEVERITY_VIEWS[finding.severity]
  const state = STATE_VIEWS[finding.state]
  return (
    <div role="listitem">
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["review-findings-card"]}
      >
        <div className={styles["review-findings-card-row"]}>
          <Divider tone={severity.tone} orientation="vertical" className="" />
          <div className={styles["review-findings-body"]}>
            <div className={styles["review-findings-title-row"]}>
              <Badge tone={severity.tone} className="">
                {severity.label}
              </Badge>
              <span className={styles["review-findings-title"]}>
                <Text element="span" size="inherit" tone="ink" weight="bold" className="">
                  <InlineMarkdown text={finding.title} />
                </Text>
              </span>
              <Badge tone={state.tone} className="">
                {state.label}
              </Badge>
            </div>
            <p className={styles["review-findings-location"]}>
              <CodeSpan
                text={finding.location}
                path={finding.location}
                checksSwatch={false}
                className={undefined}
                attributes={{}}
              >
                {finding.location}
              </CodeSpan>
            </p>
            {finding.detail !== "" && (
              <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
                <InlineMarkdown text={finding.detail} />
              </Text>
            )}
            {finding.reproduction !== "" && (
              <div className={styles["review-findings-repro"]}>
                <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
                  再現
                </Text>
                <CodeBlock
                  code={finding.reproduction}
                  isWrapped
                  hasLineNumbers={false}
                  hasCopyButton={false}
                />
              </div>
            )}
          </div>
        </div>
      </Surface>
    </div>
  )
}

function DismissedRow(props: { readonly item: Dismissed }): ReactElement {
  const { item } = props
  return (
    <div role="listitem" className={styles["review-findings-dismissed"]}>
      <Badge tone="neutral" className="">
        {DISMISSED_LABEL}
      </Badge>
      <Text element="span" size="inherit" tone="ink-soft" weight="inherit" className="">
        <InlineCodeText text={`${item.title} — ${item.reason}`} />
      </Text>
    </div>
  )
}
