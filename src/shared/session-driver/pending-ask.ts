// 答え待ち（許可要求とキャラクターからの質問）の語彙と、画面から返ってくる答えの形。
// ここは型と、外から届いた答えの検証だけ（列そのものは SDK の `canUseTool` に結び付くので駆動の側が持つ）。
// 許可要求の入力と質問文は会話の内容そのものなので、ログにもファイルにも書かない。

import { z } from "zod"

import type { ReportImageSize, UnshelvedImage } from "../report/report-image.ts"
import type { QuestionBrief } from "./question-brief.ts"
import { questionAnswerSchema, type Question, type QuestionAnswer } from "./question.ts"

/** 答え待ち1件。`id` は SDK の `toolUseID`（1つのツール呼び出しに1つ）。 */
export type PendingAsk =
  | {
      readonly kind: "permission"
      readonly id: string
      readonly toolName: string
      readonly input: Readonly<Record<string, unknown>>
    }
  | {
      readonly kind: "question"
      readonly id: string
      readonly questions: readonly Question[]
      /** 質問と突き合わせが合った添え書き。各件の `header` は `questions` のどれか1つだけを指す。無ければ空。 */
      readonly briefs: readonly QuestionBrief[]
      /** サーバが画像を格納先に置いたときに測った寸法と、置けなかった・測れなかったパス。駆動は空で渡し、セッションの管理が埋める。 */
      readonly imageSizes: readonly ReportImageSize[]
      readonly unshelvedImages: readonly UnshelvedImage[]
    }

/** 状態に登録した答え待ち1件。`askedAt` は届いた時刻（エポックミリ秒。サーバがイベントに打った時刻）。 */
export type StampedPendingAsk = PendingAsk & { readonly askedAt: number }

/** 画面から返ってくる答え。 */
export type Answer =
  /** 許可する（許可要求にだけ意味がある）。 */
  | { readonly kind: "allow" }
  /** 拒否する（許可要求・質問のどちらにも使える）。 */
  | { readonly kind: "deny" }
  /**
   * 質問に答える。`answers[i]` が `questions[i]` に対する答え（{@link QuestionAnswer}。選んだ答えか、任せたか）。
   * 1つの文字列に畳まない（畳むと記録 `question-answered` の側で選択肢と突き合わせられなくなる。SDK へ渡す形へ畳むのは駆動の側）。
   */
  | { readonly kind: "answers"; readonly answers: readonly QuestionAnswer[] }

/**
 * 画面から届いた答えのスキーマ。書き込みの経路なので zod で厳密に見る。
 * `chosen` の `labels` は自由入力の文字列も受け取れる（選択肢との一致は要求しない）。
 */
export const answerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("allow") }),
  z.object({ kind: z.literal("deny") }),
  z.object({ kind: z.literal("answers"), answers: z.array(questionAnswerSchema) }),
])
