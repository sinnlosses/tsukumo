import clsx from "clsx"
import type { ReactElement, Ref } from "react"

import { CHECK_MARK } from "../../../../../domain/phase-mark.ts"
import { BottomSheet } from "../../../../ui/bottom-sheet/bottom-sheet.tsx"
import type { InquiryLink, InquiryModel, InquiryOptionRow } from "../../stores/inquiry-answer.ts"
import { InquiryCard } from "../inquiry/inquiry.tsx"
import type { PendingAskChips } from "./domain/pending-ask-chip-list.ts"
import styles from "./pending-ask-card.module.css"

const HEAD_LABEL = "？ 答え待ち"
const SUBJECT_SEPARATOR = "· "
const ANSWER_LABEL = "これで答える"
const NEXT_LABEL = "次へ"
const ENTRUST_LABEL = "任せる"
const OMITTED_PREFIX = "ほか"
const DETAIL_LABEL = "詳しく"
const BRIEF_SHEET_LABEL = "お伺いの詳細"
const CHIPS_SHEET_LABEL = "対象の一覧"
/** 2択は2列に並べる。 */
const TWO_COLUMN_COUNT = 2

/** 開いている板。どの答え待ちに対して開いたかを持ち、別の答え待ちに替われば閉じたものとして読む。 */
export type PendingAskSheet =
  | { readonly kind: "closed" }
  | { readonly kind: "brief" | "chips"; readonly askId: string }

type ActiveInquiry = Exclude<InquiryModel, { readonly kind: "none" }>

export function PresentationalPendingAskCard(props: {
  readonly cardRef?: Ref<HTMLElement>
  readonly inquiry: ActiveInquiry
  readonly chips: PendingAskChips
  readonly sheet: PendingAskSheet
  readonly onOpenSheet: (kind: "brief" | "chips") => void
  readonly onCloseSheet: () => void
}): ReactElement {
  const { cardRef, inquiry, chips, sheet } = props
  const subject = inquiry.kind === "question" ? inquiry.header : inquiry.toolName
  const question = questionText(inquiry)
  const hasBrief = inquiry.kind === "question" && inquiry.brief !== undefined
  const recommendedReason =
    inquiry.kind === "question" ? inquiry.brief?.recommended?.reason : undefined
  const togglesOptions = inquiry.kind === "question" && inquiry.multiSelect

  return (
    <>
      <section ref={cardRef} className={styles["pending-ask-card"]} aria-label="答え待ち">
        <header className={styles["pending-ask-card-head"]}>
          <HeadLead subject={subject} />
          <span className={styles["pending-ask-card-head-end"]}>
            {hasBrief && (
              <button
                type="button"
                className={styles["pending-ask-card-detail"]}
                aria-haspopup="dialog"
                onClick={() => {
                  props.onOpenSheet("brief")
                }}
              >
                {DETAIL_LABEL}
              </button>
            )}
            <Progress inquiry={inquiry} pushed={false} />
          </span>
        </header>
        <div className={styles["pending-ask-card-scroll"]}>
          <div className={styles["pending-ask-card-ask"]}>
            <p className={styles["pending-ask-card-question"]}>{question}</p>
            {recommendedReason !== undefined && (
              <p className={styles["pending-ask-card-reason"]}>{recommendedReason}</p>
            )}
          </div>
          {chips.shown.length > 0 && (
            <ul className={styles["pending-ask-card-chips"]} data-pending-ask-chips="">
              {chips.shown.map((chip) => (
                <li className={styles["pending-ask-card-chip"]} key={chip}>
                  {chip}
                </li>
              ))}
              {chips.omittedCount > 0 && (
                <li>
                  <button
                    type="button"
                    className={styles["pending-ask-card-omitted"]}
                    aria-haspopup="dialog"
                    onClick={() => {
                      props.onOpenSheet("chips")
                    }}
                  >
                    {OMITTED_PREFIX} {chips.omittedCount}
                  </button>
                </li>
              )}
            </ul>
          )}
          {togglesOptions && <ToggleOptions inquiry={inquiry} />}
        </div>
        <div
          className={clsx(
            styles["pending-ask-card-actions"],
            togglesOptions && styles["is-after-options"],
          )}
        >
          <Answers inquiry={inquiry} />
        </div>
      </section>
      <BottomSheet
        open={sheet.kind !== "closed"}
        contentKey={`${sheet.kind}:${inquiry.id}`}
        ariaLabel={sheet.kind === "chips" ? CHIPS_SHEET_LABEL : BRIEF_SHEET_LABEL}
        onClose={props.onCloseSheet}
        header={
          <>
            <HeadLead subject={subject} />
            <Progress inquiry={inquiry} pushed />
          </>
        }
        footer={
          sheet.kind === "brief" && inquiry.kind === "question"
            ? {
                kind: "shown",
                node: (
                  <>
                    <EntrustButton link={inquiry.link} onEntrust={inquiry.onEntrust} />
                    <button
                      type="button"
                      className={clsx(
                        styles["pending-ask-card-button"],
                        styles["pending-ask-card-sheet-answer"],
                        styles["is-recommended"],
                      )}
                      aria-disabled={!inquiry.canAnswer}
                      title={inquiry.link.kind === "offline" ? inquiry.link.title : undefined}
                      onClick={inquiry.onAnswer}
                    >
                      {inquiry.last ? ANSWER_LABEL : NEXT_LABEL}
                    </button>
                  </>
                ),
              }
            : { kind: "none" }
        }
      >
        {sheet.kind === "brief" && <InquiryCard actions="none" />}
        {sheet.kind === "chips" && (
          <ul className={styles["pending-ask-card-chips"]}>
            {chips.all.map((chip) => (
              <li className={styles["pending-ask-card-chip"]} key={chip}>
                {chip}
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>
    </>
  )
}

function questionText(inquiry: ActiveInquiry): string {
  switch (inquiry.kind) {
    case "permission":
      return `${inquiry.toolName} を実行してよい？`
    case "denial":
      return `自動判定が止めた ${inquiry.toolName} を、一度だけ許可する？`
    case "question":
      return inquiry.text
  }
}

/** 「？ 答え待ち · 題」。札の頭と板の頭で同じに書く。 */
function HeadLead(props: { readonly subject: string }): ReactElement {
  return (
    <>
      <span className={styles["pending-ask-card-label"]}>{HEAD_LABEL}</span>
      <span className={styles["pending-ask-card-subject"]}>
        {SUBJECT_SEPARATOR}
        {props.subject}
      </span>
    </>
  )
}

/** 2問以上のときだけ「n / N」を出す。 */
function Progress(props: {
  readonly inquiry: ActiveInquiry
  readonly pushed: boolean
}): ReactElement | undefined {
  if (props.inquiry.questionCount <= 1) {
    return undefined
  }
  return (
    <span
      className={clsx(styles["pending-ask-card-progress"], props.pushed && styles["is-pushed"])}
    >
      {props.inquiry.progressLabel}
    </span>
  )
}

/** 複数選択の選ぶ行。転がる側に置き、キーボードで窓が縮んでも下端の塊には決める口だけを残す。 */
function ToggleOptions(props: { readonly inquiry: ActiveInquiry }): ReactElement {
  const { inquiry } = props
  return (
    <div className={styles["pending-ask-card-options"]}>
      {inquiry.options.map((option) => (
        <button
          type="button"
          className={clsx(
            styles["pending-ask-card-button"],
            option.selected && styles["is-selected"],
          )}
          aria-pressed={option.selected}
          onClick={() => {
            inquiry.onToggle(option.label)
          }}
          key={option.label}
        >
          <span className={styles["pending-ask-card-mark"]} aria-hidden="true">
            {option.selected ? CHECK_MARK : option.number}
          </span>
          <span className={styles["pending-ask-card-button-text"]}>{option.text}</span>
        </button>
      ))}
    </div>
  )
}

function Answers(props: { readonly inquiry: ActiveInquiry }): ReactElement {
  const { inquiry } = props
  if (inquiry.kind === "permission" || inquiry.kind === "denial") {
    // 選択肢は許可する側（番号 1）・拒む側の順で届く。表示は拒む側が左で、塗るのは許可する側。
    return (
      <div className={clsx(styles["pending-ask-card-grid"], styles["is-two-columns"])}>
        {inquiry.options.toReversed().map((option) => (
          <ChooseButton
            option={{ ...option, recommended: option.number === 1 }}
            numbered={false}
            link={inquiry.link}
            onChoose={inquiry.onChoose}
            key={option.label}
          />
        ))}
      </div>
    )
  }

  if (inquiry.multiSelect) {
    return (
      <div className={styles["pending-ask-card-grid"]}>
        <button
          type="button"
          className={clsx(styles["pending-ask-card-button"], styles["is-recommended"])}
          aria-disabled={!inquiry.canAnswer}
          title={inquiry.link.kind === "offline" ? inquiry.link.title : undefined}
          onClick={inquiry.onAnswer}
        >
          {inquiry.last ? ANSWER_LABEL : NEXT_LABEL}
        </button>
        <EntrustButton link={inquiry.link} onEntrust={inquiry.onEntrust} />
      </div>
    )
  }

  const twoColumns = inquiry.options.length === TWO_COLUMN_COUNT
  return (
    <div className={clsx(styles["pending-ask-card-grid"], twoColumns && styles["is-two-columns"])}>
      {inquiry.options.map((option) => (
        <ChooseButton
          option={option}
          numbered={!twoColumns}
          link={inquiry.link}
          onChoose={inquiry.onChoose}
          key={option.label}
        />
      ))}
      <EntrustButton link={inquiry.link} onEntrust={inquiry.onEntrust} />
    </div>
  )
}

function EntrustButton(props: {
  readonly link: InquiryLink
  readonly onEntrust: () => void
}): ReactElement {
  return (
    <button
      type="button"
      className={clsx(styles["pending-ask-card-button"], styles["pending-ask-card-entrust"])}
      aria-disabled={props.link.kind === "offline"}
      title={props.link.kind === "offline" ? props.link.title : undefined}
      onClick={props.onEntrust}
    >
      {ENTRUST_LABEL}
    </button>
  )
}

/** 押した瞬間に答える1つのボタン。おすすめの印のある選択肢だけを塗る。 */
function ChooseButton(props: {
  readonly option: InquiryOptionRow
  readonly numbered: boolean
  readonly link: InquiryLink
  readonly onChoose: (label: string) => void
}): ReactElement {
  const { option } = props
  return (
    <button
      type="button"
      className={clsx(
        styles["pending-ask-card-button"],
        option.recommended && styles["is-recommended"],
      )}
      aria-disabled={props.link.kind === "offline"}
      title={props.link.kind === "offline" ? props.link.title : undefined}
      onClick={() => {
        props.onChoose(option.label)
      }}
    >
      {props.numbered && (
        <span className={styles["pending-ask-card-mark"]} aria-hidden="true">
          {option.number}
        </span>
      )}
      <span className={styles["pending-ask-card-button-text"]}>{option.text}</span>
    </button>
  )
}
