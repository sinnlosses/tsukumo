// お伺いの札と広げた板が共有する中身（頭・本文・操作の行）。
// 頭に種類・`header` かツール名・待っている時間（2問以上のときは「n / N」を前に）と末尾のボタン、本文に問いの文か対象の全文・添え書きの塊（聞く理由・事実・おすすめの理由）・左に選択肢の縦の並びと右にフォーカスした選択肢の詳細、下端に操作の行を置く。
// 操作の行は札の下端に残り、本文と選択肢の側が札の内側で転がる。

import clsx from "clsx"
import type { ReactElement, ReactNode } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { FirstNoteList } from "../../../../ui/first-note-list/first-note-list.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { InquiryActions, InquiryFace, InquiryShown, OpenInquiry } from "./hooks/use-inquiry.ts"
import { InquiryBrief, InquiryDetail, InquiryDetailHint } from "./inquiry-detail.tsx"
import { InquiryOption } from "./inquiry-option.tsx"
import styles from "./inquiry.module.css"

/** 札の `region` の名前。頭には字を出さない。 */
export const INQUIRY_REGION_LABEL = "お伺い"

const KIND_LABEL = {
  permission: "許可",
  denial: "自動判定",
  question: "質問",
} satisfies Record<OpenInquiry["kind"], string>
const DENIAL_TEXT =
  "自動判定がこの操作を止めました。一度だけ許可すると、同じ呼び出しを1回だけ通します"
const DENIAL_REASON_PREFIX = "理由: "
const BACK_LABEL = "戻る"
const CONFIRM_NOTE = "戻せない操作。⏎ だけでは確定しない"
const WRITING_NOTE = "入力欄の答えで答えます"
const ANSWER_STEP_LABEL = {
  confirm: "これで確定する",
  answer: "これで答える",
  next: "次へ",
} satisfies Record<InquiryFace["answerStep"], string>
/** ボタンに添えるキーの字。 */
const ANSWER_STEP_KEY = {
  confirm: "⇧⏎",
  answer: "⏎",
  next: "⏎",
} satisfies Record<InquiryFace["answerStep"], string>
const WAITED_PREFIX = "待って"
/** 入力欄に書いて記録した答え（まだ送っていない問のぶん）の前置き。 */
const WRITTEN_ANSWER_PREFIX = "入力欄に書いた答え: "

/** 頭。末尾のボタン（「広げる」か「閉じる」）は呼び手が渡す。 */
export function InquiryHead(props: InquiryShown & { readonly children: ReactNode }): ReactElement {
  const { inquiry, face } = props

  return (
    <HStack
      element="header"
      name={{ kind: "none" }}
      gap="sm"
      align="center"
      justify="start"
      wrap="wrap"
      className={styles["inquiry-head"]}
    >
      <Text
        element="span"
        size="secondary"
        tone="state-warn"
        weight="bold"
        className={styles["inquiry-kind"]}
      >
        {KIND_LABEL[inquiry.kind]}
      </Text>
      {(inquiry.kind === "permission" || inquiry.kind === "denial") && (
        <Text
          element="span"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["inquiry-tool"]}
        >
          {inquiry.toolName}
        </Text>
      )}
      {inquiry.kind === "question" && (
        <Text
          element="span"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["inquiry-subject"]}
        >
          {inquiry.header}
        </Text>
      )}
      {face.progress !== undefined && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["inquiry-progress"]}
        >
          {face.progress}
        </Text>
      )}
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="inherit"
        className={styles["inquiry-waited"]}
      >
        {WAITED_PREFIX} {face.waited}
      </Text>
      {props.children}
    </HStack>
  )
}

export function InquiryBody(props: InquiryShown): ReactElement {
  const { inquiry, face } = props

  return (
    <div className={styles["inquiry-body"]}>
      {inquiry.kind === "question" && (
        <Text
          element="p"
          size="inherit"
          tone="inherit"
          weight="bold"
          className={styles["inquiry-text"]}
        >
          {inquiry.text}
        </Text>
      )}
      {inquiry.kind === "denial" && (
        <>
          <Text
            element="p"
            size="inherit"
            tone="inherit"
            weight="bold"
            className={styles["inquiry-text"]}
          >
            {DENIAL_TEXT}
          </Text>
          <Text
            element="p"
            size="secondary"
            tone="ink-quiet"
            weight="inherit"
            className={styles["inquiry-text"]}
          >
            {DENIAL_REASON_PREFIX}
            {inquiry.reason}
          </Text>
        </>
      )}
      {face.target !== undefined && (
        <div className={styles["inquiry-target"]}>
          <Surface
            tone="surface"
            space="none"
            radius="md"
            shadow="none"
            className={styles["inquiry-target-face"]}
          >
            <pre className={styles["inquiry-target-text"]}>{face.target}</pre>
          </Surface>
        </div>
      )}
      {inquiry.kind === "question" && inquiry.brief !== undefined && (
        <InquiryBrief brief={inquiry.brief} />
      )}
      {inquiry.kind === "question" && inquiry.writing && (
        <Text
          element="p"
          size="secondary"
          tone="state-warn"
          weight="bold"
          className={styles["inquiry-writing-note"]}
        >
          {WRITING_NOTE}
        </Text>
      )}
      <div className={clsx(styles["inquiry-choose"], face.detailed && styles["is-detailed"])}>
        <ul className={styles["inquiry-options"]}>
          {inquiry.options.map((option) => (
            <InquiryOption
              option={option}
              multiSelect={inquiry.multiSelect}
              dimmed={inquiry.kind === "question" && inquiry.writing}
              onToggle={inquiry.onToggle}
              onFocus={inquiry.onFocus}
              key={option.label}
            />
          ))}
        </ul>
        {face.detail.kind === "focused" && (
          <InquiryDetail
            askId={inquiry.id}
            imageSource={face.detail.imageSource}
            option={face.detail.option}
          />
        )}
        {face.detail.kind === "hint" && <InquiryDetailHint />}
      </div>
      {inquiry.kind === "question" && inquiry.writtenAnswer !== "" && (
        <Text
          element="p"
          size="secondary"
          tone="state-warn"
          weight="inherit"
          className={styles["inquiry-written"]}
        >
          {WRITTEN_ANSWER_PREFIX}
          {inquiry.writtenAnswer}
        </Text>
      )}
      <FirstNoteList {...face.firstNotes} />
    </div>
  )
}

export function InquiryFoot(props: InquiryShown & InquiryActions): ReactElement {
  const { inquiry, face } = props

  return (
    <HStack
      element="footer"
      name={{ kind: "none" }}
      gap="sm"
      align="center"
      justify="end"
      wrap="wrap"
      className={styles["inquiry-foot"]}
    >
      {inquiry.showBack && (
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["inquiry-back"]}
          onClick={inquiry.onBack}
        >
          {BACK_LABEL}
        </Button>
      )}
      {face.answerStep === "confirm" && (
        <Text
          element="span"
          size="secondary"
          tone="state-warn"
          weight="bold"
          className={styles["inquiry-confirm-note"]}
        >
          {CONFIRM_NOTE}
        </Text>
      )}
      {face.choiceNote !== undefined && (
        <Text
          element="span"
          size="secondary"
          tone="state-warn"
          weight="bold"
          className={styles["inquiry-confirm-note"]}
        >
          {face.choiceNote}
        </Text>
      )}
      {inquiry.kind === "question" && inquiry.entrust.kind === "offered" && (
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={inquiry.link.kind === "offline"}
          title={face.offlineTitle}
          disclosure={{ kind: "none" }}
          className={styles["inquiry-back"]}
          onClick={props.onEntrust}
        >
          {inquiry.entrust.label}
        </Button>
      )}
      <Button
        variant="warning"
        size="secondary"
        pressed="none"
        disabled={!inquiry.canAnswer}
        title={face.offlineTitle}
        disclosure={{ kind: "none" }}
        className={styles["inquiry-answer"]}
        onClick={props.onAnswer}
      >
        <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
          {ANSWER_STEP_LABEL[face.answerStep]}
        </Text>
        <span className={styles["inquiry-key"]} aria-hidden="true">
          {ANSWER_STEP_KEY[face.answerStep]}
        </span>
      </Button>
    </HStack>
  )
}
