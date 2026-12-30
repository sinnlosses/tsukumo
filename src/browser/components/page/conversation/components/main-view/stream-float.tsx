// 会話の流れの下端に浮く口。
// お伺いのカードが見える範囲の外にあるときの「お伺い ↓」と、上へ送って読んでいるときの矢印の口（作業中は末尾へ、完了のあとは最新のやり取りへ）を1つだけ出す。
// 狭い画面では、お伺いが画面の下の答え待ちのカードに出るので、矢印の口だけを出す。
// 「お伺い ↓」は、押してもフォーカスを移さない。

import clsx from "clsx"
import type { ReactElement } from "react"

import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { useInquiryJump } from "../../../../../stores/inquiry-jump.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { ArrowDownIcon } from "../../../../ui/icon/icon.tsx"
import { RoundButton } from "../../../../ui/round-button/round-button.tsx"
import { useInquiryCardVisibility } from "../../stores/inquiry-card-visibility.ts"
import { followNewestTurn, travelToNewest } from "../../stores/turn-travel.ts"
import { useInquiryAnswer } from "../hooks/use-inquiry-answer.ts"
import { streamFloatOf } from "./domain/stream-float.ts"
import type { TailReturn } from "./domain/tail-return.ts"
import styles from "./main-view.module.css"

const INQUIRY_LABEL = "お伺い ↓"

const TAIL_LABEL = "末尾へ"

const NEWEST_LABEL = "最新へ"

export function StreamFloat(props: { readonly tail: TailReturn }): ReactElement | undefined {
  const phone = usePhoneWidth()
  const inquiry = useInquiryAnswer()
  const cardVisible = useInquiryCardVisibility((state) => state.visible)
  const requestJump = useInquiryJump((state) => state.requestJump)

  const float = streamFloatOf({
    inquiryOutOfSight: !phone && inquiry.kind !== "none" && !cardVisible,
    tail: props.tail,
  })
  switch (float.kind) {
    case "none":
      return undefined
    case "newest":
      return <ArrowFloat label={NEWEST_LABEL} unseen={0} />
    case "tail":
      return (
        <ArrowFloat
          label={float.unseen > 0 ? `${TAIL_LABEL}（新しい行 ${float.unseen}件）` : TAIL_LABEL}
          unseen={float.unseen}
        />
      )
    case "inquiry":
      return (
        <div className={styles["stream-float"]}>
          <div className={clsx(styles["stream-float-body"], styles["is-warn"])}>
            <Button
              variant="warning"
              size="label"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className={styles["stream-float-button"]}
              onClick={() => {
                followNewestTurn()
                requestJump({ focus: false })
              }}
            >
              {INQUIRY_LABEL}
            </Button>
          </div>
        </div>
      )
  }
}

function ArrowFloat(props: { readonly label: string; readonly unseen: number }): ReactElement {
  return (
    <div className={styles["stream-float"]}>
      <div className={styles["stream-float-tail"]}>
        <RoundButton
          action={{ kind: "press", onClick: travelToNewest }}
          ariaLabel={props.label}
          title={props.label}
          disabled={false}
          emphasis="quiet"
          className={styles["stream-float-tail-button"]}
        >
          <ArrowDownIcon />
        </RoundButton>
        {props.unseen > 0 && (
          <span aria-hidden="true" className={styles["stream-float-count"]}>
            {props.unseen}
          </span>
        )}
      </div>
    </div>
  )
}
