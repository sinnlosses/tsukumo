// お伺いの広げた板。札と同じ中身を画面いっぱいの板に出し、Esc は板を閉じる側に任せる。

import clsx from "clsx"
import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { Dialog } from "../../../../ui/dialog/dialog.tsx"
import type { InquiryOpenBoard, InquiryShown } from "./hooks/use-inquiry.ts"
import { INQUIRY_REGION_LABEL, InquiryBody, InquiryFoot, InquiryHead } from "./inquiry-face.tsx"
import styles from "./inquiry.module.css"

const BOARD_LABEL = "お伺い（広げた板）"
const COLLAPSE_LABEL = "閉じる"

export function InquiryBoard({
  ref,
  onKeyDown,
  onAnswer,
  onEntrust,
  onClose,
  inquiry,
  face,
}: InquiryShown & InquiryOpenBoard): ReactElement {
  return (
    <Dialog
      open={true}
      ariaLabel={BOARD_LABEL}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={onClose}
      className={styles["inquiry-board"]}
    >
      <section
        className={clsx(styles["inquiry"], styles["is-board"])}
        ref={ref}
        tabIndex={-1}
        aria-label={INQUIRY_REGION_LABEL}
        onKeyDown={(event) => onKeyDown(event.nativeEvent)}
      >
        <InquiryHead inquiry={inquiry} face={face}>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["inquiry-expand"]}
            onClick={onClose}
          >
            {COLLAPSE_LABEL}
          </Button>
        </InquiryHead>
        <InquiryBody inquiry={inquiry} face={face} />
        <InquiryFoot inquiry={inquiry} face={face} onAnswer={onAnswer} onEntrust={onEntrust} />
      </section>
    </Dialog>
  )
}
