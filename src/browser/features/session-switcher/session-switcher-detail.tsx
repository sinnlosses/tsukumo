// セッション1件のまとめ（題・短縮IDや期間などの1行・要約・残り・キャラクターの最後のセリフ）と、題の右の切り替えるボタン。

import type { ReactElement, ReactNode } from "react"

import { summaryParagraphs } from "../../../shared/session/session-digest.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import { Button } from "../../components/ui/button/button.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import styles from "./session-switcher-detail.module.css"
import type { SessionSwitcherRow } from "./session-switcher-row.ts"
import { SessionTitleEditor } from "./session-title-editor.tsx"
import type { SessionDigestView } from "./use-session-digest.ts"
import type { SessionRowActions } from "./use-session-row-action.ts"

const NO_SUMMARY = "要約はまだ無い（このセッションの report に要約が書かれていない）"
const REMAINING_LABEL = "残り："
const LOADING = "読み込み中…"
const UNAVAILABLE = "このセッションの記録は読めなかった"
const CURRENT_REASON = "いま開いている"
const BLOCKED_REASON = "作業が終わると切り替えられる"
const SWITCH_LABEL = "切り替える"

type SessionSwitcherDetailProps = {
  readonly row: SessionSwitcherRow
  readonly digest: SessionDigestView
  /** 最後のセリフの前に出すキャラクターの顔。 */
  readonly face: ReactNode
  readonly actions: SessionRowActions
  readonly blocked: boolean
  readonly blockedTitle?: string
  readonly onSwitch: (sessionId: SessionId) => void
}

export function SessionSwitcherDetail(props: SessionSwitcherDetailProps): ReactElement {
  const { row, digest, actions } = props
  const facts = [
    row.shortId,
    row.rangeLabel,
    ...(digest.kind === "known" ? [`依頼 ${String(digest.requestCount)}`] : []),
    ...row.taskIds,
    ...(row.worktree === "" ? [] : [row.worktree]),
  ]
  return (
    <section className={styles["session-switcher-detail"]} aria-label={`セッション ${row.shortId}`}>
      <div className={styles["session-switcher-detail-head"]}>
        <SessionTitleEditor
          key={row.sessionId}
          heading={row.heading}
          ownHeading={row.ownHeading}
          onRename={(title) => {
            actions.rename(row.sessionId, title)
          }}
          refusalTitle={actions.renameRefusalTitle(row)}
          place={{ kind: "pane" }}
        />
        <SwitchAction
          row={row}
          blocked={props.blocked}
          blockedTitle={props.blockedTitle}
          onSwitch={props.onSwitch}
        />
      </div>
      <SessionFacts facts={facts} />
      <DigestBody digest={digest} face={props.face} />
    </section>
  )
}

/** 題の下の1行。入りきらない値は、値の切れ目で次の行へ送る。 */
export function SessionFacts({ facts }: { readonly facts: readonly string[] }): ReactElement {
  return (
    <p className={styles["session-switcher-detail-facts"]}>
      {facts.map((fact, index) => (
        <span key={`${String(index)}-${fact}`}>{fact}</span>
      ))}
    </p>
  )
}

export function SwitchAction({
  row,
  blocked,
  blockedTitle,
  onSwitch,
}: Pick<
  SessionSwitcherDetailProps,
  "row" | "blocked" | "blockedTitle" | "onSwitch"
>): ReactElement {
  if (row.current) {
    return <span className={styles["session-switcher-detail-reason"]}>{CURRENT_REASON}</span>
  }
  return (
    <>
      {blocked && (
        <span className={styles["session-switcher-detail-reason"]}>{BLOCKED_REASON}</span>
      )}
      <Button
        variant="primary"
        size="secondary"
        pressed="none"
        disabled={blocked}
        ariaLabel={`${row.shortId} に${SWITCH_LABEL}`}
        disclosure={{ kind: "none" }}
        title={blockedTitle}
        className={styles["session-switcher-switch"]}
        onClick={() => {
          onSwitch(row.sessionId)
        }}
      >
        {SWITCH_LABEL}
      </Button>
    </>
  )
}

export function DigestBody({
  digest,
  face,
}: Pick<SessionSwitcherDetailProps, "digest" | "face">): ReactElement {
  if (digest.kind !== "known") {
    return (
      <Text element="p" size="secondary" tone="ink-quiet" weight="inherit" className="">
        {digest.kind === "loading" ? LOADING : UNAVAILABLE}
      </Text>
    )
  }
  return (
    <>
      {digest.summary === undefined ? (
        <Text element="p" size="secondary" tone="ink-quiet" weight="inherit" className="">
          {NO_SUMMARY}
        </Text>
      ) : (
        summaryParagraphs(digest.summary).map((paragraph, index) => (
          <p key={`${String(index)}-${paragraph}`} className={styles["session-switcher-paragraph"]}>
            {paragraph}
          </p>
        ))
      )}
      {digest.remaining !== undefined && (
        <p className={styles["session-switcher-paragraph"]} data-remaining="true">
          {REMAINING_LABEL}
          {digest.remaining}
        </p>
      )}
      {digest.lastLine !== undefined && (
        <p className={styles["session-switcher-last-line"]}>
          {face}
          <span>「{digest.lastLine}」</span>
        </p>
      )}
    </>
  )
}
