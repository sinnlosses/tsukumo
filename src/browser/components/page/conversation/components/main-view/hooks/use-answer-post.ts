// `<AnswerPost>` のロジック。札と本文は `answerPostOf`、「答え直す」の口は `useRedoAnswer`。

import type { MainViewQuestion } from "../../../../../../../shared/session/main-view-shape.ts"
import { answerPostOf, type AnswerPost } from "../domain/question-answer-post.ts"
import { useRedoAnswer, type RedoAnswer } from "./use-redo-answer.ts"

export type AnswerPostProps = {
  readonly entry: MainViewQuestion
  /** いちばん新しいやり取りの、いちばん新しい答えか。 */
  readonly redo: boolean
}

export type AnswerPostModel = {
  readonly post: AnswerPost
  readonly redo: RedoAnswer
}

export function useAnswerPost(props: AnswerPostProps): AnswerPostModel {
  return {
    post: answerPostOf(props.entry),
    redo: useRedoAnswer(props.entry, props.redo),
  }
}
