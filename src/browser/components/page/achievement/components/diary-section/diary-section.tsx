// 日記の区画。
// 立ち絵・頭の行・この日の名前・できるようになったこと・吹き出し・利用者のひとこと・振り返りのボタン（または3フェーズの進み）を持つ。
import clsx from "clsx"
import type { ReactElement } from "react"

import { DIARY_STAGES, type DiaryStage } from "../../../../../../shared/diary/diary.ts"
import { useReportReveal } from "../../../../../domain/reveal/use-report-reveal.ts"
import { revealMotionNow } from "../../../../../stores/gear-preference-seed.ts"
import { Portrait } from "../../../../frame/portrait.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { DiaryWriterPortrait } from "../../domain/diary-writer.ts"
import { UNREADABLE_DIARY_NOTE } from "../../domain/review-note.ts"
import type {
  AchievementReviewButton,
  AchievementWriting,
  DiarySectionBubble,
  DiarySectionModel,
} from "../../hooks/use-achievement.ts"
import type { DiaryReplyModel } from "../../hooks/use-diary-reply.ts"
import { AbilityList } from "../ability-list/ability-list.tsx"
import { DiaryReply } from "../diary-reply/diary-reply.tsx"
import styles from "./diary-section.module.css"

const STAGE_LABEL = {
  read: "この日のタスクを読む",
  write: "日記を書く",
  pick: "いちばんを選ぶ",
} as const satisfies Record<DiaryStage, string>

type DiarySectionProps = {
  readonly diary: DiarySectionModel
  readonly isFetching: boolean
  readonly writing: AchievementWriting
  readonly portrait: DiaryWriterPortrait
  readonly reveal: boolean
  /** 書き上げの演出を見せる側に立ったときに呼ぶ。 */
  readonly onRevealed: () => void
  readonly review: AchievementReviewButton
  /** 頭の行の「日記帳で読む」。押すとこの日の見開きが開く。 */
  readonly onOpenDiaryBook: () => void
  /** できるようになったことの行。押すとこの日の見開きを、その行のタスクに印を付けて開く。 */
  readonly onOpenAbility: (taskId: string) => void
  /** 吹き出しの直下の、利用者のひとこと。 */
  readonly reply: DiaryReplyModel
}

export function DiarySection(props: DiarySectionProps): ReactElement {
  const { diary } = props
  if (diary.kind === "failed") {
    return (
      <Text element="p" size="body" tone="ink-quiet" weight="inherit" className="">
        成果を取れなかった。
      </Text>
    )
  }

  const { dayFields } = diary

  return (
    <section
      aria-label="この日の日記"
      className={clsx(styles["achievement-diary"], props.isFetching && styles["is-fetching"])}
    >
      {props.portrait.portrait.portraitImage !== undefined && (
        <Portrait
          url={props.portrait.portrait.portraitImage.url}
          fallbackUrl={props.portrait.portrait.portraitImage.fallbackUrl}
          altText={props.portrait.portrait.altText}
          expression="default"
          motion={undefined}
          className={styles["achievement-diary-portrait"]}
        />
      )}
      <div className={styles["achievement-diary-body"]}>
        <Header
          portrait={props.portrait}
          diary={diary}
          writing={props.writing}
          onOpenDiaryBook={props.onOpenDiaryBook}
        />
        {dayFields.kind === "fields" && (
          <>
            <h2 className={styles["achievement-diary-day-name"]}>{dayFields.name}</h2>
            <AbilityList abilities={dayFields.abilities} onOpenAbility={props.onOpenAbility} />
          </>
        )}
        <Bubble bubble={diary.bubble} reveal={props.reveal} onRevealed={props.onRevealed} />
        {props.reply.kind === "shown" && <DiaryReply reply={props.reply} />}
        {props.writing.kind === "writing" && <Progress stage={props.writing.stage} />}
        {dayFields.kind === "count" && (
          <Text
            element="p"
            size="secondary"
            tone="ink-quiet"
            weight="inherit"
            className={styles["achievement-diary-count"]}
          >
            {dayFields.label}
          </Text>
        )}
        {diary.bubble.kind !== "unreadable" && (
          <Controls
            writing={props.writing}
            review={props.review}
            nudging={diary.bubble.kind === "nudge"}
          />
        )}
      </div>
    </section>
  )
}

function Header(props: {
  readonly portrait: DiaryWriterPortrait
  readonly diary: Extract<DiarySectionModel, { readonly kind: "shown" }>
  readonly writing: AchievementWriting
  readonly onOpenDiaryBook: () => void
}): ReactElement {
  const { diary, writing } = props

  return (
    <div className={styles["achievement-diary-header"]}>
      <Text
        element="span"
        size="label"
        tone="accent"
        weight="bold"
        className={styles["achievement-diary-name"]}
      >
        {props.portrait.name}の日記
      </Text>
      {writing.kind === "writing" ? (
        <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
          いま書いています…
        </Text>
      ) : (
        diary.reviewedLabel.kind === "shown" && (
          <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
            {diary.reviewedLabel.label}
          </Text>
        )
      )}
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={!diary.canOpenBook}
        disclosure={{ kind: "none" }}
        className={styles["achievement-diary-open-book"]}
        onClick={props.onOpenDiaryBook}
      >
        日記帳で読む
      </Button>
    </div>
  )
}

function Bubble(props: {
  readonly bubble: DiarySectionBubble
  readonly reveal: boolean
  readonly onRevealed: () => void
}): ReactElement {
  const { bubble } = props

  if (bubble.kind === "blank") {
    return <div className={styles["achievement-diary-bubble-empty"]} />
  }

  if (bubble.kind === "notes" || bubble.kind === "unreadable") {
    const notes = bubble.kind === "notes" ? bubble.notes : [UNREADABLE_DIARY_NOTE]
    return (
      <div className={styles["achievement-diary-bubble-empty"]}>
        {notes.map((note) => (
          <Text key={note} element="p" size="body" tone="ink-quiet" weight="inherit" className="">
            {note}
          </Text>
        ))}
      </div>
    )
  }

  if (bubble.kind === "nudge") {
    return (
      <div
        className={clsx(
          styles["achievement-diary-bubble-empty"],
          styles["achievement-diary-bubble-nudge"],
        )}
      >
        {bubble.lines.map((line) => (
          <Text key={line} element="p" size="body" tone="ink" weight="inherit" className="">
            {line}
          </Text>
        ))}
      </div>
    )
  }

  return (
    <WrittenBubble
      key={bubble.key}
      paragraphs={bubble.paragraphs}
      reveal={props.reveal}
      onRevealed={props.onRevealed}
    />
  )
}

function WrittenBubble(props: {
  readonly paragraphs: readonly string[]
  readonly reveal: boolean
  readonly onRevealed: () => void
}): ReactElement {
  const { rootRef } = useReportReveal(
    props.reveal,
    props.onRevealed,
    styles["achievement-diary-pop"],
    revealMotionNow,
  )
  return (
    <div ref={rootRef} className={styles["achievement-diary-bubble"]}>
      {props.paragraphs.map((paragraph, index) => (
        <Text
          key={`${String(index)}-${paragraph}`}
          element="p"
          size="body"
          tone="ink"
          weight="inherit"
          className=""
        >
          {paragraph}
        </Text>
      ))}
    </div>
  )
}

function Progress(props: { readonly stage: DiaryStage }): ReactElement {
  const currentIndex = DIARY_STAGES.indexOf(props.stage)
  return (
    <ol className={styles["achievement-diary-progress"]}>
      {DIARY_STAGES.map((stage, index) => (
        <li
          key={stage}
          className={styles["achievement-diary-progress-item"]}
          data-state={
            index < currentIndex ? "done" : index === currentIndex ? "current" : "pending"
          }
        >
          {STAGE_LABEL[stage]}
        </li>
      ))}
    </ol>
  )
}

/**
 * 振り返りのボタン、または進行中の「振り返り中…」。
 * 呼ぶのは `view.kind === "ready"` のときだけ。
 * 振り返りは会話の画面に何も出さないので、会話の画面へ移る口は置かない。
 */
function Controls(props: {
  readonly writing: AchievementWriting
  readonly review: AchievementReviewButton
  /** 誘いの枠のとき、ボタンを枠線から塗りにする。 */
  readonly nudging: boolean
}): ReactElement {
  if (props.writing.kind === "writing") {
    return (
      <div className={styles["achievement-review"]}>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={true}
          disclosure={{ kind: "none" }}
          className={styles["achievement-review-button"]}
          onClick={() => {}}
        >
          <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
            振り返り中…
          </Text>
        </Button>
      </div>
    )
  }

  const { review } = props

  return (
    <div className={styles["achievement-review"]}>
      <Button
        variant={props.nudging ? "primary" : "secondary"}
        size="secondary"
        pressed="none"
        disabled={review.availability.kind === "blocked"}
        disclosure={{ kind: "none" }}
        className={styles["achievement-review-button"]}
        onClick={review.onReview}
      >
        <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
          {review.label}
        </Text>
      </Button>
      {review.availability.kind === "blocked" && review.availability.reason !== "" && (
        <Text element="p" size="secondary" tone="ink-quiet" weight="inherit" className="">
          {review.availability.reason}
        </Text>
      )}
    </div>
  )
}
