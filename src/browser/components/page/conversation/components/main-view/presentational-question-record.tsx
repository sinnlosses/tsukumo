// メインビューに残す質問の記録の器。
// 「何を聞いて、どう答えたか」を1つの塊で出す。選ばれた答えには印を付ける。
// 自由入力の答えは選択肢の並びの下に別の行として出す。

import clsx from "clsx"
import type { ReactElement, ReactNode } from "react"

import {
  detailBlockClassName,
  QuestionPreviewMarkdown,
} from "../../../../../features/report/markdown.tsx"
import { Disclosure } from "../../../../ui/disclosure/disclosure.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { hasDetail, InquiryBrief, InquiryDetail, InquiryOptionList } from "../inquiry/inquiry.tsx"
import type {
  QuestionRecordAnswerRow,
  QuestionRecordBriefModel,
  QuestionRecordModel,
  QuestionRecordPreviewRow,
  QuestionRecordQuestionModel,
} from "./hooks/use-question-record.ts"
import styles from "./main-view.module.css"
import { RedoAnswerButton } from "./redo-answer-button.tsx"

const FREE_TEXT_SUFFIX = "（自由入力）"
const ENTRUSTED_MARK = "→"
const PREVIEWS_SUMMARY = "比べた内容"
const CARD_BRIEF_SUMMARY = "質問のときの詳細"
const ASKED_BRIEF_SUMMARY = "聞いたときの詳細"
const ASKED_MARK = "?"

type PresentationalQuestionRecordProps = QuestionRecordModel

export function PresentationalQuestionRecord(
  props: PresentationalQuestionRecordProps,
): ReactElement {
  if (props.form === "asked") {
    return (
      <section className={styles["question-asked"]}>
        {props.questions.map((question) => (
          <AskedLine toolUseId={props.toolUseId} question={question} key={question.key} />
        ))}
      </section>
    )
  }
  return (
    <section className={styles["tool-block"]}>
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["tool-block-face"]}
      >
        {props.questions.map((question) => (
          <QuestionBlock toolUseId={props.toolUseId} question={question} key={question.key} />
        ))}
        {props.redo.kind === "offered" && (
          <div className={styles["tool-block-foot"]}>
            <RedoAnswerButton onRedo={props.redo.onRedo} />
          </div>
        )}
      </Surface>
    </section>
  )
}

function QuestionBlock(props: {
  readonly toolUseId: string
  readonly question: QuestionRecordQuestionModel
}): ReactElement {
  const { question } = props

  return (
    <div className={styles["question-record"]}>
      <Text
        element="h3"
        size="body"
        tone="inherit"
        weight="bold"
        className={styles["question-record-heading"]}
      >
        {question.header}: {question.text}
      </Text>
      <ul className={styles["question-options"]}>
        {question.answers.map((row) => (
          <AnswerRow row={row} multiSelect={question.multiSelect} key={row.key} />
        ))}
      </ul>
      {question.brief !== undefined && (
        <BriefDetails
          toolUseId={props.toolUseId}
          brief={question.brief}
          multiSelect={question.multiSelect}
          summary={CARD_BRIEF_SUMMARY}
        />
      )}
      {question.previews.length > 0 && (
        <PreviewDetails toolUseId={props.toolUseId} question={question} />
      )}
    </div>
  )
}

/** 広い画面の聞いた1行。選択肢の一覧は出さない（答えは利用者の投稿に出る）。 */
function AskedLine(props: {
  readonly toolUseId: string
  readonly question: QuestionRecordQuestionModel
}): ReactElement {
  const { question } = props

  return (
    <div className={styles["question-asked-line"]}>
      <Text
        element="h3"
        size="body"
        tone="inherit"
        weight="bold"
        className={styles["question-asked-heading"]}
      >
        <Text element="span" size="inherit" tone="accent" weight="inherit" className="">
          {ASKED_MARK}
        </Text>{" "}
        {question.header}: {question.text}
      </Text>
      {question.brief !== undefined && (
        <BriefDetails
          toolUseId={props.toolUseId}
          brief={question.brief}
          multiSelect={question.multiSelect}
          summary={ASKED_BRIEF_SUMMARY}
        />
      )}
      {question.previews.length > 0 && (
        <PreviewDetails toolUseId={props.toolUseId} question={question} />
      )}
    </div>
  )
}

function PreviewDetails(props: {
  readonly toolUseId: string
  readonly question: QuestionRecordQuestionModel
}): ReactElement {
  const { question } = props

  return (
    // 開くまで中身を描かない。一度開いたあとは閉じても外さない（`useQuestionRecord`）。
    <PreviewsFace>
      <Disclosure
        onToggle={question.onTogglePreviews}
        gap="block"
        summaryTone="ink-quiet"
        summarySize="secondary"
        className=""
        summaryClassName=""
        summary={PREVIEWS_SUMMARY}
      >
        {question.previewsOpened &&
          question.previews.map((preview) => (
            <PreviewBlock
              toolUseId={props.toolUseId}
              preview={preview}
              multiSelect={question.multiSelect}
              key={preview.label}
            />
          ))}
      </Disclosure>
    </PreviewsFace>
  )
}

function BriefDetails(props: {
  readonly toolUseId: string
  readonly brief: QuestionRecordBriefModel
  readonly multiSelect: boolean
  readonly summary: string
}): ReactElement {
  const { brief } = props

  return (
    <PreviewsFace>
      <Disclosure
        onToggle={brief.onToggle}
        gap="block"
        summaryTone="ink-quiet"
        summarySize="secondary"
        className=""
        summaryClassName=""
        summary={props.summary}
      >
        {brief.opened && (
          <>
            <InquiryBrief brief={brief.brief} />
            <InquiryOptionList options={brief.options} multiSelect={props.multiSelect} />
            {brief.options.filter(hasDetail).map((option) => (
              <InquiryDetail
                askId={props.toolUseId}
                imageSource={brief.imageSource}
                option={option}
                key={option.label}
              />
            ))}
          </>
        )}
      </Disclosure>
    </PreviewsFace>
  )
}

/** 開閉の `Disclosure` を包む、地の沈んだ（`ground`）箱。外側の置き方（margin）もこの要素が持つ。 */
function PreviewsFace(props: { readonly children: ReactNode }): ReactElement {
  return (
    <Surface
      tone="ground"
      space="none"
      radius="md"
      shadow="none"
      className={styles["question-previews"]}
    >
      {props.children}
    </Surface>
  )
}

function AnswerRow(props: {
  readonly row: QuestionRecordAnswerRow
  readonly multiSelect: boolean
}): ReactElement {
  const { row, multiSelect } = props

  if (row.isEntrusted) {
    return (
      <li className={clsx(styles["question-option"], styles["is-chosen"])}>
        <Text element="span" size="inherit" tone="accent" weight="inherit" className="">
          {ENTRUSTED_MARK}
        </Text>{" "}
        {row.label}
      </li>
    )
  }

  return (
    <li
      className={clsx(
        styles["question-option"],
        row.chosen && styles["is-chosen"],
        row.isFreeText && styles["is-free-text"],
      )}
    >
      <QuestionMark chosen={row.chosen} multiSelect={multiSelect} /> {row.label}
      {row.isFreeText && FREE_TEXT_SUFFIX}
    </li>
  )
}

function PreviewBlock(props: {
  readonly toolUseId: string
  readonly preview: QuestionRecordPreviewRow
  readonly multiSelect: boolean
}): ReactElement {
  const { preview, multiSelect } = props

  return (
    // レポートと同じ見た目（report-notation.module.css の `.detail-block` の子のセレクタ）に乗せる。
    <div className={detailBlockClassName}>
      <Text
        element="p"
        size="inherit"
        tone="inherit"
        weight="semibold"
        className={styles["question-preview-label"]}
      >
        <QuestionMark chosen={preview.chosen} multiSelect={multiSelect} /> {preview.label}
      </Text>
      <QuestionPreviewMarkdown
        text={preview.preview}
        toolUseId={props.toolUseId}
        unshelved={preview.unshelved}
      />
    </div>
  )
}

/**
 * 選んだ印（単一選択は `●`/`○`、複数選択は `■`/`□`）を包む要素。
 * 文字そのものは常に DOM に残す（`::before` に移すと支援技術とコピーで拾えなくなるため）。
 * 色は選んだ側（`chosen`）だけに `accent` を当て、選ばなかった側は親の `.question-option` の色をそのまま継ぐ。
 * 形の違い（丸か四角か）が単一選択か複数選択かを運び、色は選んだかどうかだけを運ぶ。
 * 折りたたみの中の preview の札（`question-preview-label`）も同じ印を使う。
 */
function QuestionMark(props: {
  readonly chosen: boolean
  readonly multiSelect: boolean
}): ReactElement {
  const mark = props.multiSelect ? (props.chosen ? "■" : "□") : props.chosen ? "●" : "○"
  return (
    <Text
      element="span"
      size="inherit"
      tone={props.chosen ? "accent" : "inherit"}
      weight="inherit"
      className=""
    >
      {mark}
    </Text>
  )
}
