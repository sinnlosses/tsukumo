// 狭い画面（760px 以下）の頭の2段目。広い画面では描かれない（幅を見て出すのは `useScreenNav`）。
// 仕事の会話の画面は、差し込まれた進み具合のプログレスバーと ≡ の1行。プログレスバーの無い局面も1行の高さのまま ≡ だけを出す。
// 雑談は状態の語と経過・≡、ほかの画面は「‹ 会話へ」・状態の語と経過・画面の名前・≡ の1行。
// どの局面も ≡ の左隣に使用量のカードを置く。

import type { ReactElement, ReactNode } from "react"

import { Spinner } from "../../../ui/spinner/spinner.tsx"
import { usePhoneHeadHeight } from "../hooks/use-phone-head-height.ts"
import {
  usePhoneHead,
  type PhoneHeadSource,
  type PhoneHeadShownStatus,
} from "../hooks/use-phone-head.ts"
import styles from "./phone-head.module.css"

type PhoneHeadProps = {
  readonly source: PhoneHeadSource
  /** 右端に置く、引き出しを開く ≡。 */
  readonly drawerToggle: ReactNode
  /** 仕事の会話の画面で ≡ の左に置く、進み具合のプログレスバー。 */
  readonly workStrip: ReactNode
  /** ≡ の左隣に置く使用量のカード。どの画面の頭にも出す。 */
  readonly usageCard: ReactNode
}

const BACK_LABEL = "‹ 会話へ"

export function PhoneHead(props: PhoneHeadProps): ReactElement {
  const head = usePhoneHead(props.source)
  const headRef = usePhoneHeadHeight()

  return (
    <div className={styles["phone-head"]} ref={headRef} data-phone-head={head.kind}>
      {head.kind === "work" && (
        <>
          {head.back.kind === "shown" && (
            <a className={styles["phone-head-back"]} href={head.back.href}>
              {BACK_LABEL}
            </a>
          )}
          <div className={styles["phone-head-strip"]}>
            {head.greeting ? (
              <div className={styles["phone-head-waiting"]} role="status">
                <span className={styles["phone-head-waiting-mark"]} aria-hidden="true" />
                依頼を待っています
              </div>
            ) : (
              props.workStrip
            )}
          </div>
        </>
      )}
      {head.kind === "chat" && (
        <div className={styles["phone-head-main"]}>
          <PhoneHeadStatusLine status={head.status} />
        </div>
      )}
      {head.kind === "screen" && (
        <>
          <a className={styles["phone-head-back"]} href={head.backHref}>
            {BACK_LABEL}
          </a>
          <div className={styles["phone-head-main"]}>
            {head.status.kind === "shown" && <PhoneHeadStatusLine status={head.status} />}
            <div className={styles["phone-head-title"]}>{head.title}</div>
          </div>
        </>
      )}
      {props.usageCard}
      {props.drawerToggle}
    </div>
  )
}

function PhoneHeadStatusLine(props: { readonly status: PhoneHeadShownStatus }): ReactElement {
  const { status } = props
  return (
    <div
      className={styles["phone-head-status"]}
      data-work-state={status.state}
      data-chat-idle={status.chatIdle}
    >
      {status.mark === "spinner" ? (
        <Spinner className={styles["phone-head-spinner"]} />
      ) : (
        <span className={styles["phone-head-mark"]} aria-hidden="true">
          {status.mark}
        </span>
      )}
      <span className={styles["phone-head-word"]}>{status.wordLabel}</span>
      {status.elapsedLabel !== "" && (
        <span className={styles["phone-head-elapsed"]}>{status.elapsedLabel}</span>
      )}
      {status.readingLabel !== "" && (
        <span className={styles["phone-head-reading"]}>{status.readingLabel}</span>
      )}
    </div>
  )
}
