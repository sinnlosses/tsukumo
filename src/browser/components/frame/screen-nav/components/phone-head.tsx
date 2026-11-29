// 狭い画面（760px 以下）の頭。広い画面では描かれない（幅を見て出すのは `useScreenNav`）。
// 仕事の会話の画面は、差し込まれた進み具合のプログレスバーと ≡ の1行。プログレスバーの無い局面も1行の高さのまま ≡ だけを出す。
// 雑談とほかの画面は、顔か「‹ 会話へ」・状態の語と経過・題・≡ の1行。

import type { ReactElement, ReactNode } from "react"

import { Spinner } from "../../../ui/spinner/spinner.tsx"
import { CharacterFace } from "../../character-face.tsx"
import { usePhoneHeadHeight } from "../hooks/use-phone-head-height.ts"
import { usePhoneHead, type PhoneHead, type PhoneHeadSource } from "../hooks/use-phone-head.ts"
import styles from "./phone-head.module.css"

type PhoneHeadProps = {
  readonly source: PhoneHeadSource
  /** 右端に置く、引き出しを開く ≡。 */
  readonly drawerToggle: ReactNode
  /** 仕事の会話の画面で ≡ の左に置く、進み具合のプログレスバー。 */
  readonly workStrip: ReactNode
}

const BACK_LABEL = "‹ 会話へ"

export function PhoneHead(props: PhoneHeadProps): ReactElement {
  const head = usePhoneHead(props.source)
  const headRef = usePhoneHeadHeight()

  return (
    <div className={styles["phone-head"]} ref={headRef} data-phone-head={head.kind}>
      {head.kind === "work" ? (
        <>
          {head.back.kind === "shown" && (
            <a className={styles["phone-head-back"]} href={head.back.href}>
              {BACK_LABEL}
            </a>
          )}
          <div className={styles["phone-head-strip"]}>{props.workStrip}</div>
        </>
      ) : (
        <PhoneHeadLine head={head} />
      )}
      {props.drawerToggle}
    </div>
  )
}

function PhoneHeadLine(props: {
  readonly head: Extract<PhoneHead, { readonly kind: "line" }>
}): ReactElement {
  const { head } = props
  return (
    <>
      {head.lead.kind === "face" ? (
        <CharacterFace
          url={head.lead.face.url}
          alt={head.lead.face.alt}
          className={styles["phone-head-face"]}
        />
      ) : (
        <a className={styles["phone-head-back"]} href={head.lead.href}>
          {BACK_LABEL}
        </a>
      )}
      <div className={styles["phone-head-main"]}>
        {head.status.kind === "shown" && (
          <div
            className={styles["phone-head-status"]}
            data-work-state={head.status.state}
            data-chat-idle={head.status.chatIdle}
          >
            {head.status.mark === "spinner" ? (
              <Spinner className={styles["phone-head-spinner"]} />
            ) : (
              <span className={styles["phone-head-mark"]} aria-hidden="true">
                {head.status.mark}
              </span>
            )}
            <span className={styles["phone-head-word"]}>{head.status.wordLabel}</span>
            {head.status.elapsedLabel !== "" && (
              <span className={styles["phone-head-elapsed"]}>{head.status.elapsedLabel}</span>
            )}
            {head.status.readingLabel !== "" && (
              <span className={styles["phone-head-reading"]}>{head.status.readingLabel}</span>
            )}
          </div>
        )}
        <div className={styles["phone-head-title"]}>{head.title}</div>
      </div>
    </>
  )
}
