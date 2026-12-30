// 最終レポートの上の「作業の経過」。

import { Fragment, type ReactElement } from "react"

import type { TaskSummaryResult } from "../../../../../../shared/repository/task-summary.ts"
import type { MainViewTurn } from "../../../../../domain/main-view/main-view-shape.ts"
import { Disclosure } from "../../../../ui/disclosure/disclosure.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { useViewedSpeech } from "../../stores/viewed-speech.ts"
import { AnswerPost } from "./answer-post.tsx"
import { foldSummaryOf, type ProgressItem } from "./domain/stream-item-list.ts"
import {
  PLAIN_PRESENTATION,
  pinnedPlaceOf,
  streamPresentationOf,
} from "./domain/stream-presentation.ts"
import { FoldedStep } from "./folded-step.tsx"
import styles from "./main-view.module.css"
import { QuestionRecord } from "./question-record.tsx"
import { ReadingRow } from "./reading-row.tsx"
import { PlanCard, PostRow, SayRow } from "./stream-card.tsx"

type ProgressFoldProps = {
  readonly items: readonly ProgressItem[]
  readonly turn: MainViewTurn
  readonly tasks: TaskSummaryResult
  readonly questionForm: "card" | "asked"
  readonly redoToolUseId: string
  /** 読み上げ用のキャラクターの名前。 */
  readonly speakerName: string
}

/** 最終レポートの上の「作業の経過」。フェーズの札・セリフ・補足の投稿・質問の記録・本文（1行の畳みの形）を届いた順に入れる。 */
export function ProgressFold(props: ProgressFoldProps): ReactElement {
  const { turn } = props
  const viewed = useViewedSpeech((state) => state.viewed)
  // 畳みの中は終わった経過なので、いまの一言は無い（留めた行だけが明るくなる）。
  const presentations = streamPresentationOf(props.items, {
    live: false,
    follow: false,
    pinned: pinnedPlaceOf(props.items, turn.id, viewed),
  })
  return (
    <Disclosure
      gap="none"
      summarySize="label"
      className={styles["progress-fold"]}
      summaryClassName=""
      summary={foldSummaryOf(props.items)}
    >
      <VStack
        element="div"
        name={{ kind: "none" }}
        gap="md"
        align="stretch"
        justify="start"
        wrap="nowrap"
        className={styles["progress-fold-steps"]}
      >
        {props.items.map((item, index) => {
          const presentation = presentations[index] ?? PLAIN_PRESENTATION
          switch (item.kind) {
            case "plan":
              return <PlanCard record={item.record} key={`plan:${String(index)}`} />
            case "say":
              return (
                <ReadingRow turnId={turn.id} item={item} key={`say:${String(index)}`}>
                  <SayRow
                    row={item}
                    turnId={turn.id}
                    presentation={presentation}
                    speakerName={props.speakerName}
                  />
                </ReadingRow>
              )
            case "post":
              return (
                <ReadingRow turnId={turn.id} item={item} key={`post:${String(index)}`}>
                  <PostRow turn={turn} tasks={props.tasks} row={item} presentation={presentation} />
                </ReadingRow>
              )
            case "question":
              return (
                <Fragment key={`question:${item.entry.toolUseId}`}>
                  <ReadingRow turnId={turn.id} item={item}>
                    <QuestionRecord
                      entry={item.entry}
                      form={props.questionForm}
                      redo={item.entry.toolUseId === props.redoToolUseId}
                    />
                  </ReadingRow>
                  {props.questionForm === "asked" && (
                    <ReadingRow turnId={turn.id} item={{ kind: "answer", entry: item.entry }}>
                      <AnswerPost
                        entry={item.entry}
                        redo={item.entry.toolUseId === props.redoToolUseId}
                      />
                    </ReadingRow>
                  )}
                </Fragment>
              )
            case "body":
              return (
                <FoldedStep
                  step={item.step}
                  turnId={turn.id}
                  hasInterimReport={turn.hasInterimReport}
                  key={`body:${String(item.step.id)}`}
                />
              )
          }
        })}
      </VStack>
    </Disclosure>
  )
}
