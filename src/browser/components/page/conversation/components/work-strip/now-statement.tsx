// 進み具合のプログレスバーの、いまの手順の一文。

import clsx from "clsx"
import type { ReactElement } from "react"

import { PencilIcon, ReadIcon, RunIcon } from "../../../../ui/icon/icon.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import {
  nowStepKeyOf,
  targetPartsOf,
  type Doing,
  type NowStepToolKind,
} from "./domain/now-step-statement.ts"
import type { WorkStripNow } from "./hooks/use-work-strip-now.ts"
import styles from "./work-strip.module.css"

/**
 * いまの手順の一文。手順が替わるあいだは、抜ける文と入る文を同じ1マスに重ね、上へ抜けて下から入れる。
 * 抜ける文の動きが終わったら `onLeft` で消す。
 */
export function NowStatement(props: {
  readonly now: Extract<WorkStripNow, { readonly kind: "shown" }>
}): ReactElement {
  const { now } = props
  return (
    <span className={styles["work-strip-now"]} data-work-strip-now="">
      {now.leaving.kind === "statement" && (
        <NowSentence
          statement={now.leaving.statement}
          motion="leaving"
          onAnimationEnd={now.onLeft}
          key={`leaving:${nowStepKeyOf(now.leaving.statement)}`}
        />
      )}
      <NowSentence
        statement={now.statement}
        motion={now.leaving.kind === "statement" ? "entering" : "still"}
        key={now.key}
      />
    </span>
  )
}

function ToolKindMark(props: { readonly kind: NowStepToolKind }): ReactElement {
  switch (props.kind) {
    case "write":
      return <ToolKindFrame label="書き換え" icon={<PencilIcon />} />
    case "read":
      return <ToolKindFrame label="読み取り" icon={<ReadIcon />} />
    case "run":
      return <ToolKindFrame label="実行" icon={<RunIcon />} />
    default:
      return props.kind satisfies never
  }
}

function ToolKindFrame(props: {
  readonly label: string
  readonly icon: ReactElement
}): ReactElement {
  return (
    <span
      className={styles["work-strip-now-kind"]}
      role="img"
      aria-label={props.label}
      title={props.label}
    >
      {props.icon}
    </span>
  )
}

function NowSentence(props: {
  readonly statement: Doing
  readonly motion: "still" | "entering" | "leaving"
  readonly onAnimationEnd?: () => void
}): ReactElement {
  const { statement, motion } = props
  const { head, tail } = targetPartsOf(statement.target, statement.mono)
  return (
    <span
      className={styles["work-strip-now-sentence"]}
      data-motion={motion}
      aria-hidden={motion === "leaving" ? "true" : undefined}
      title={statement.retryDetail === "" ? undefined : statement.retryDetail}
      onAnimationEnd={props.onAnimationEnd}
    >
      {statement.toolKind !== undefined && <ToolKindMark kind={statement.toolKind} />}
      {statement.target !== "" && (
        <span
          className={clsx(
            styles["work-strip-now-target"],
            statement.mono && styles["is-mono"],
            tail !== "" && !head.endsWith("/") && styles["is-spaced"],
          )}
        >
          <Text
            element="span"
            size="label"
            tone="ink"
            weight="inherit"
            className={styles["work-strip-now-head"]}
          >
            {head}
          </Text>
          {tail !== "" && (
            <Text
              element="span"
              size="label"
              tone="ink"
              weight="inherit"
              className={styles["work-strip-now-fixed"]}
            >
              {tail}
            </Text>
          )}
        </span>
      )}
      {statement.particle !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-fixed"]}
        >
          {statement.particle}
        </Text>
      )}
      {statement.verb !== "" && (
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="semibold"
          className={styles["work-strip-now-fixed"]}
        >
          {statement.verb}
        </Text>
      )}
      {statement.elapsed !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-elapsed"]}
        >
          {statement.elapsed}
        </Text>
      )}
      {statement.aside !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-aside"]}
        >
          {statement.aside}
        </Text>
      )}
    </span>
  )
}
