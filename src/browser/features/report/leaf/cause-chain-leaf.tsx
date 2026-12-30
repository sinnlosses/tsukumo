// `CauseChain`（原因の連鎖）を Markdown に戻さず直接描く。
// 縦の線と点の位置、印を文の下へ回す狭い器の形は cause-chain-leaf.css が決める。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Divider } from "../../../components/ui/divider/divider.tsx"
import { StatusDot, type StatusDotProps } from "../../../components/ui/status-dot/status-dot.tsx"
import { Surface } from "../../../components/ui/surface/surface.tsx"
import { Text, type TextWeight } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { InlineCodeText, InlineMarkdown, textLeafClassNames } from "../markdown.tsx"
import { type Certainty, CertaintyBadge } from "./certainty-badge.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type CauseChainPart = Extract<A2uiReportComponent, { readonly component: "CauseChain" }>
type FixState = NonNullable<CauseChainPart["fix"]>["state"]

type ChainRole = "symptom" | "why" | "root" | "fix"

type ChainMark =
  | { readonly kind: "certainty"; readonly certainty: Certainty }
  | { readonly kind: "fix"; readonly state: FixState }

type ChainRow = {
  readonly role: ChainRole
  readonly text: string
  readonly evidence: string
  readonly howToVerify: string
  readonly dot: StatusDotProps["tone"]
  readonly mark: ChainMark
}

const ROLE_VIEWS = {
  symptom: { label: "症状", weight: "inherit", accent: false },
  why: { label: "なぜ", weight: "inherit", accent: false },
  root: { label: "根本の原因", weight: "bold", accent: true },
  fix: { label: "対処", weight: "bold", accent: false },
} as const satisfies Record<ChainRole, { label: string; weight: TextWeight; accent: boolean }>

const FIX_MARKS = {
  done: { mark: "✓", label: "実施済み", tone: "ok", dot: "ok" },
  proposed: { mark: "", label: "提案", tone: "outline-neutral", dot: "neutral" },
} as const satisfies Record<
  FixState,
  { mark: string; label: string; tone: "ok" | "outline-neutral"; dot: StatusDotProps["tone"] }
>

export function CauseChainLeaf(props: {
  readonly part: A2uiReportPart<"CauseChain">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["cause-chain"]}>
        <div className={styles["cause-chain-grid"]}>
          <ol className={styles["cause-chain-list"]}>
            {chainRowsOf(part).map((row, index) => (
              <ChainRowView key={`${String(index)}:${row.role}`} row={row} />
            ))}
          </ol>
          {part.ruledOut.length > 0 && <RuledOut items={part.ruledOut} />}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

function chainRowsOf(part: CauseChainPart): readonly ChainRow[] {
  const symptom: ChainRow = {
    role: "symptom",
    ...part.symptom,
    howToVerify: "",
    dot: "neutral",
    mark: { kind: "certainty", certainty: "confirmed" },
  }
  const links = part.links.map((link, index): ChainRow => {
    const root = index === part.links.length - 1
    return {
      role: root ? "root" : "why",
      text: link.text,
      evidence: link.evidence,
      howToVerify: link.certainty === "confirmed" ? "" : link.howToVerify,
      dot: root ? "accent" : "neutral",
      mark: { kind: "certainty", certainty: link.certainty },
    }
  })
  const fix: readonly ChainRow[] =
    part.fix === undefined
      ? []
      : [
          {
            role: "fix",
            text: part.fix.text,
            evidence: part.fix.evidence,
            howToVerify: "",
            dot: FIX_MARKS[part.fix.state].dot,
            mark: { kind: "fix", state: part.fix.state },
          },
        ]
  return [symptom, ...links, ...fix]
}

function ChainRowView(props: { readonly row: ChainRow }): ReactElement {
  const { row } = props
  const view = ROLE_VIEWS[row.role]
  const cells = (
    <>
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="inherit"
        className={styles["cause-chain-role"]}
      >
        {view.label}
      </Text>
      <span className={styles["cause-chain-rail"]}>
        <Divider tone="strong" orientation="vertical" className={styles["cause-chain-line"]} />
        <span className={styles["cause-chain-dot"]} aria-hidden="true">
          <StatusDot tone={row.dot} label={view.label} />
        </span>
      </span>
      <div className={styles["cause-chain-body"]}>
        <Text element="p" size="inherit" tone="ink" weight={view.weight} className="">
          <InlineMarkdown text={row.text} />
        </Text>
        {row.evidence !== "" && (
          <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
            <InlineMarkdown text={row.evidence} />
          </Text>
        )}
        {row.howToVerify !== "" && (
          <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
            確かめ方 <InlineMarkdown text={row.howToVerify} />
          </Text>
        )}
      </div>
      <span className={styles["cause-chain-mark"]}>
        <ChainMarkView mark={row.mark} />
      </span>
    </>
  )
  return (
    <li className={styles["cause-chain-row"]} data-role={row.role}>
      {view.accent ? (
        <Surface
          tone="accent"
          space="none"
          radius="md"
          shadow="none"
          className={styles["cause-chain-face"]}
        >
          {cells}
        </Surface>
      ) : (
        <div className={styles["cause-chain-face"]}>{cells}</div>
      )}
    </li>
  )
}

function ChainMarkView(props: { readonly mark: ChainMark }): ReactElement {
  const { mark } = props
  switch (mark.kind) {
    case "certainty":
      return <CertaintyBadge certainty={mark.certainty} />
    case "fix": {
      const fix = FIX_MARKS[mark.state]
      return (
        <Badge tone={fix.tone} className={styles["verdict-badge"]}>
          {fix.mark !== "" && (
            <span className={textLeafClassNames.claimMark} aria-hidden="true">
              {fix.mark}
            </span>
          )}
          {fix.label}
        </Badge>
      )
    }
  }
}

function RuledOut(props: { readonly items: CauseChainPart["ruledOut"] }): ReactElement {
  return (
    <div className={styles["cause-chain-ruled"]}>
      <Divider
        tone="strong"
        orientation="horizontal"
        className={styles["cause-chain-ruled-rule"]}
      />
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="inherit"
        className={styles["cause-chain-role"]}
      >
        除外した仮説
      </Text>
      <ul className={styles["cause-chain-ruled-list"]}>
        {props.items.map((item, index) => (
          <li key={`${String(index)}:${item.hypothesis}`}>
            <Text element="span" size="inherit" tone="ink-quiet" weight="inherit" className="">
              <span aria-hidden="true">✕ </span>
            </Text>
            <Text element="span" size="inherit" tone="ink-soft" weight="inherit" className="">
              <InlineCodeText text={item.hypothesis} />
            </Text>
            <Text
              element="span"
              size="inherit"
              tone="ink-quiet"
              weight="inherit"
              className={styles["cause-chain-reason"]}
            >
              <InlineCodeText text={item.reason} />
            </Text>
          </li>
        ))}
      </ul>
    </div>
  )
}
