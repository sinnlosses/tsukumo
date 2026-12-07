// お伺いのカードの器。広い画面の札（開いているときは広げた板も）と、狭い画面の板の中に置く本文だけの札を出し分ける。

import clsx from "clsx"
import type { ReactElement } from "react"

import { ExpandButton } from "../../../../ui/expand-button/expand-button.tsx"
import type {
  InquiryCardSection,
  InquirySection,
  InquiryShown,
  InquiryView,
} from "./hooks/use-inquiry.ts"
import { InquiryBoard } from "./inquiry-board.tsx"
import { INQUIRY_REGION_LABEL, InquiryBody, InquiryFoot, InquiryHead } from "./inquiry-face.tsx"
import styles from "./inquiry.module.css"

export function PresentationalInquiry(props: InquiryView): ReactElement | undefined {
  if (props.kind === "none") {
    return undefined
  }
  if (props.kind === "sheet") {
    return <SheetSection inquiry={props.inquiry} face={props.face} {...props.sheet} />
  }
  return (
    <>
      <CardSection inquiry={props.inquiry} face={props.face} {...props.card} />
      {props.board.kind === "open" && (
        <InquiryBoard inquiry={props.inquiry} face={props.face} {...props.board} />
      )}
    </>
  )
}

/** 狭い画面の板の中の札。頭と操作の行は板が持つ。 */
function SheetSection({
  ref,
  onKeyDown,
  inquiry,
  face,
}: InquiryShown & InquirySection): ReactElement {
  return (
    <section
      className={clsx(styles["inquiry"], styles["is-bare"])}
      data-inquiry=""
      ref={ref}
      tabIndex={-1}
      aria-label={INQUIRY_REGION_LABEL}
      onKeyDown={(event) => onKeyDown(event.nativeEvent)}
    >
      <InquiryBody inquiry={inquiry} face={face} />
    </section>
  )
}

function CardSection({
  ref,
  onKeyDown,
  onAnswer,
  onEntrust,
  onOpen,
  inquiry,
  face,
}: InquiryShown & InquiryCardSection): ReactElement {
  return (
    <section
      className={styles["inquiry"]}
      data-inquiry=""
      ref={ref}
      tabIndex={-1}
      aria-label={INQUIRY_REGION_LABEL}
      onKeyDown={(event) => onKeyDown(event.nativeEvent)}
    >
      <InquiryHead inquiry={inquiry} face={face}>
        <ExpandButton className={styles["inquiry-expand"]} onClick={onOpen} />
      </InquiryHead>
      <InquiryBody inquiry={inquiry} face={face} />
      <InquiryFoot inquiry={inquiry} face={face} onAnswer={onAnswer} onEntrust={onEntrust} />
    </section>
  )
}
