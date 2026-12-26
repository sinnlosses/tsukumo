import clsx from "clsx"
import type { ReactElement, Ref } from "react"

import { CHECK_MARK } from "../../../../../../shared/session/phase-mark.ts"
import { BottomSheet } from "../../../../ui/bottom-sheet/bottom-sheet.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Text, type TextTone, type TextWeight } from "../../../../ui/text/text.tsx"
import type { InquiryLink, InquiryModel, InquiryOptionRow } from "../../domain/inquiry-answer.ts"
import { Inquiry } from "../inquiry/inquiry.tsx"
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
              <Button
                variant="ghost"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "dialog" }}
                className={styles["pending-ask-card-detail"]}
                onClick={() => {
                  props.onOpenSheet("brief")
                }}
              >
                {DETAIL_LABEL}
              </Button>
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
                  <Button
                    variant="ghost"
                    size="label"
                    pressed="none"
                    disabled={false}
                    disclosure={{ kind: "dialog" }}
                    className={styles["pending-ask-card-omitted"]}
                    onClick={() => {
                      props.onOpenSheet("chips")
                    }}
                  >
                    {OMITTED_PREFIX} {chips.omittedCount}
                  </Button>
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
                    <Button
                      variant="warning"
                      size="subheading"
                      pressed="none"
                      disabled={!inquiry.canAnswer}
                      disclosure={{ kind: "none" }}
                      title={inquiry.link.kind === "offline" ? inquiry.link.title : undefined}
                      className={styles["pending-ask-card-sheet-answer"]}
                      onClick={inquiry.onAnswer}
                    >
                      <ButtonContent tone="inherit" weight="inherit">
                        {inquiry.last ? ANSWER_LABEL : NEXT_LABEL}
                      </ButtonContent>
                    </Button>
                  </>
                ),
              }
            : { kind: "none" }
        }
      >
        {sheet.kind === "brief" && <Inquiry actions="none" />}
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
        <Button
          variant="outline"
          size="subheading"
          pressed={option.selected ? "on" : "off"}
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["pending-ask-card-button"]}
          onClick={() => {
            inquiry.onToggle(option.label)
          }}
          key={option.label}
        >
          <ButtonContent
            mark={option.selected ? CHECK_MARK : option.number}
            tone="inherit"
            weight={option.selected ? "semibold" : "normal"}
          >
            {option.text}
          </ButtonContent>
        </Button>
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
        <Button
          variant="warning"
          size="subheading"
          pressed="none"
          disabled={!inquiry.canAnswer}
          disclosure={{ kind: "none" }}
          title={inquiry.link.kind === "offline" ? inquiry.link.title : undefined}
          className={styles["pending-ask-card-button"]}
          onClick={inquiry.onAnswer}
        >
          <ButtonContent tone="inherit" weight="inherit">
            {inquiry.last ? ANSWER_LABEL : NEXT_LABEL}
          </ButtonContent>
        </Button>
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
    <Button
      variant="outline"
      size="subheading"
      pressed="none"
      disabled={props.link.kind === "offline"}
      disclosure={{ kind: "none" }}
      title={props.link.kind === "offline" ? props.link.title : undefined}
      className={styles["pending-ask-card-entrust"]}
      onClick={props.onEntrust}
    >
      <ButtonContent tone="ink-quiet" weight="normal">
        {ENTRUST_LABEL}
      </ButtonContent>
    </Button>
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
    <Button
      variant={option.recommended ? "warning" : "outline"}
      size="subheading"
      pressed="none"
      disabled={props.link.kind === "offline"}
      disclosure={{ kind: "none" }}
      title={props.link.kind === "offline" ? props.link.title : undefined}
      className={styles["pending-ask-card-button"]}
      onClick={() => {
        props.onChoose(option.label)
      }}
    >
      <ButtonContent
        mark={props.numbered ? option.number : undefined}
        tone="inherit"
        weight={option.recommended ? "inherit" : "normal"}
      >
        {option.text}
      </ButtonContent>
    </Button>
  )
}

/**
 * 答えのボタンの中身。番号と字の並びは、Astryx が children を包む span の内側のここで組む。
 * ボタンのアクセシブルネームは children の字から作られるので、字は children で受ける。
 */
function ButtonContent(props: {
  readonly mark?: number | string
  readonly tone: TextTone
  readonly weight: TextWeight
  readonly children: string
}): ReactElement {
  return (
    <span className={styles["pending-ask-card-button-content"]}>
      {props.mark !== undefined && (
        <span className={styles["pending-ask-card-mark"]} aria-hidden="true">
          {props.mark}
        </span>
      )}
      <Text
        element="span"
        size="subheading"
        tone={props.tone}
        weight={props.weight}
        className={styles["pending-ask-card-button-text"]}
      >
        {props.children}
      </Text>
    </span>
  )
}
