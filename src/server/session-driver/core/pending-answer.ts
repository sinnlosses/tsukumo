// 答え待ちの列。
// SDK の `canUseTool` に届いた許可要求と、PreToolUse の hook（`withAskAnswer`）に届いたキャラクターからの質問を登録し、画面から答えが来るまで Promise を保留する。
// 自動判定の拒否に一度だけ許可した呼び出しは登録せずに許可する（印は `DenialGrants` が持つ）。
//
// 許可要求の入力と質問文は会話の内容そのものなので、ログにもファイルにも書かない。

import type { Answer, PendingAsk } from "../../../shared/session-driver/pending-ask.ts"
import type { QuestionBrief } from "../../../shared/session-driver/question-brief.ts"
import {
  parseQuestions,
  type Question,
  type QuestionAnswer,
} from "../../../shared/session-driver/question.ts"
import { reviewQuestionBriefing } from "../../question/core/question-brief.ts"

/** キャラクターが質問するときのツール名。これだけを質問として扱う。 */
const ASK_USER_QUESTION_TOOL_NAME = "AskUserQuestion"

/** 拒否したときにモデルへ返す定型文。入力の中身は含めない。 */
const DENY_MESSAGE = "利用者が実行を許可しなかった"

/** SDK へ返す `answers` は質問1件に対して1つの文字列なので、複数選んだ答えはこれでつなぐ。 */
const ANSWER_SEPARATOR = "、"

const ENTRUSTED_ANSWER =
  "判断を任せる。おすすめの選択肢があればそれを、無ければあとで戻せる選択肢を選んで進め、何を選んだかを伝えてほしい"

/**
 * `canUseTool` の戻り値に渡せる形。
 * SDK の `PermissionResult` と同じ構造に保つ（SDK の型は import せず、駆動がそのまま返す）。
 */
export type AnswerResult =
  | { readonly behavior: "allow"; readonly updatedInput: Record<string, unknown> }
  | { readonly behavior: "deny"; readonly message: string }

/** 登録するときに渡すもの。`signal` はターンが中断されたときに立つ（SDK が渡してくる）。 */
export type AskRequest = {
  readonly id: string
  readonly toolName: string
  readonly input: Readonly<Record<string, unknown>>
  readonly signal?: AbortSignal
}

/**
 * 列の外へ知らせるもの。
 * `onChange` は登録されたとき・解決したときの合図（画面の更新）。
 * `onAnswered` は質問に答えが付いたとき1回だけ（メインビューに残す質問の記録）。
 * `granted` は一度だけの許可の記録を引く口（`DenialGrants.takeArmed`）。`true` を返した呼び出しは登録せずに許可する。
 */
export type PendingAnswerHandlers = {
  readonly granted: (toolUseId: string) => boolean
  readonly onChange: (pending: readonly PendingAsk[]) => void
  readonly onAnswered: (
    toolUseId: string,
    questions: readonly Question[],
    answers: readonly QuestionAnswer[],
    briefs: readonly QuestionBrief[],
  ) => void
  /** 添え書きの不足・不一致で `AskUserQuestion` を断ったときに、理由の名前だけで知らせる。 */
  readonly onRefused?: (reason: string) => void
}

export type PendingAnswerQueue = {
  /** 1件登録して、答えが来るまで待つ。中断されたときは拒否として解決する。 */
  readonly ask: (request: AskRequest) => Promise<AnswerResult>
  /**
   * 登録されているものに答える。解決済み・知らない id は無視して `false` を返す
   * （同じボタンを二度押しても2回目は何も起きない）。答えの種類が合わないときも無視する。
   */
  readonly answer: (id: string, answer: Answer) => boolean
  /**
   * 次の `AskUserQuestion` に載せる添え書きを預かる（前に預かったものは置き換わる）。
   * 次の `AskUserQuestion` で合っても合わなくても使い切り、許可要求では使わない。
   */
  readonly holdBrief: (briefs: readonly QuestionBrief[]) => void
  readonly dropBrief: () => void
  /** 登録されているものを全て拒否として畳み、預かった添え書きも捨てる。何も登録されていなければ何も知らせない。 */
  readonly settleAll: () => void
  /** 今の答え待ち。登録された順（先頭がいちばん古い）。 */
  readonly list: () => readonly PendingAsk[]
}

/**
 * 答え待ちの列を作る。
 * 状態（保留中の Promise の解決関数）を持つのはここだけ。
 * 駆動側はこの列を通してしか `canUseTool` の応答を決めない。
 */
export function createPendingAnswerQueue(handlers: PendingAnswerHandlers): PendingAnswerQueue {
  const entries = new Map<string, Entry>()
  const detachers = new Map<string, () => void>()

  let heldBrief: readonly QuestionBrief[] = []

  const takeBrief = (): readonly QuestionBrief[] => {
    const taken = heldBrief
    heldBrief = []
    return taken
  }

  const list = (): readonly PendingAsk[] => [...entries.values()].map((entry) => entry.ask)

  const settle = (id: string, entry: Entry, result: AnswerResult): void => {
    entries.delete(id)
    detachers.get(id)?.()
    detachers.delete(id)
    entry.resolve(result)
    handlers.onChange(list())
  }

  return {
    ask: (request) =>
      new Promise<AnswerResult>((resolve) => {
        const held = request.toolName === ASK_USER_QUESTION_TOOL_NAME ? takeBrief() : []
        if (request.signal?.aborted === true) {
          resolve({ behavior: "deny", message: DENY_MESSAGE })
          return
        }
        if (handlers.granted(request.id)) {
          resolve({ behavior: "allow", updatedInput: { ...request.input } })
          return
        }
        const questions =
          request.toolName === ASK_USER_QUESTION_TOOL_NAME
            ? parseQuestions(request.input)
            : undefined
        const briefing =
          questions === undefined ? undefined : reviewQuestionBriefing(questions, held)
        if (briefing?.kind === "rejected") {
          handlers.onRefused?.(briefing.reason)
          resolve({ behavior: "deny", message: briefing.message })
          return
        }
        const entry: Entry = {
          ask:
            questions === undefined
              ? permissionAsk(request)
              : questionAsk(request, questions, briefing?.briefs ?? []),
          input: request.input,
          resolve,
        }
        entries.set(request.id, entry)
        // 中断されたターンの許可要求は答えられないまま残る。
        // 放っておくと列の先頭を塞ぐので、拒否として畳む（SDK は応答が無いとそのツールを止めたまま待ち続ける）。
        const onAbort = (): void => {
          if (entries.get(request.id) === entry) {
            settle(request.id, entry, { behavior: "deny", message: DENY_MESSAGE })
          }
        }
        request.signal?.addEventListener("abort", onAbort, { once: true })
        detachers.set(request.id, () => request.signal?.removeEventListener("abort", onAbort))
        handlers.onChange(list())
      }),

    holdBrief: (briefs) => {
      heldBrief = briefs
    },

    dropBrief: () => {
      heldBrief = []
    },

    settleAll: () => {
      heldBrief = []
      if (entries.size === 0) {
        return
      }
      for (const [id, entry] of entries) {
        entries.delete(id)
        detachers.get(id)?.()
        detachers.delete(id)
        entry.resolve({ behavior: "deny", message: DENY_MESSAGE })
      }
      handlers.onChange(list())
    },

    answer: (id, answer) => {
      const entry = entries.get(id)
      if (entry === undefined) {
        return false
      }

      const result = toAnswerResult(entry, answer)
      if (result === undefined) {
        return false
      }

      // 質問の記録は答えが確定したここ1回だけ知らせる（未回答のまま終わった質問は残さない）。
      // 解決より先に知らせるので、答えを受けて動き出したツールのイベントより前に記録が登録される。
      if (entry.ask.kind === "question" && answer.kind === "answers") {
        handlers.onAnswered(id, entry.ask.questions, answer.answers, entry.ask.briefs)
      }

      settle(id, entry, result)
      return true
    },

    list,
  }
}

type Entry = {
  readonly ask: PendingAsk
  readonly input: Readonly<Record<string, unknown>>
  readonly resolve: (result: AnswerResult) => void
}

/**
 * `AskUserQuestion` でも `questions` の形が読めないときは許可要求として扱う（選択肢を出せないので、許可／拒否で答えてもらうしかない）。
 */
function permissionAsk(request: AskRequest): PendingAsk {
  return { kind: "permission", id: request.id, toolName: request.toolName, input: request.input }
}

function questionAsk(
  request: AskRequest,
  questions: readonly Question[],
  briefs: readonly QuestionBrief[],
): PendingAsk {
  return {
    kind: "question",
    id: request.id,
    questions,
    briefs,
    imageSizes: [],
    unshelvedImages: [],
  }
}

/**
 * 答えを `canUseTool` の戻り値の形にする。
 * 答えの種類が答え待ちの種類に合わないときは undefined を返し、答え待ちをそのまま残す。
 * 質問の答えは `updatedInput.answers`（質問文 → 選ばれたラベル）に組む。
 * `questions` は受け取ったものをそのまま返す（こちらで組み直さない）。
 */
function toAnswerResult(entry: Entry, answer: Answer): AnswerResult | undefined {
  if (answer.kind === "deny") {
    return { behavior: "deny", message: DENY_MESSAGE }
  }

  if (answer.kind === "allow") {
    return entry.ask.kind === "permission"
      ? { behavior: "allow", updatedInput: { ...entry.input } }
      : undefined
  }

  if (entry.ask.kind !== "question") {
    return undefined
  }

  return {
    behavior: "allow",
    updatedInput: { ...entry.input, answers: answersRecord(entry.ask.questions, answer.answers) },
  }
}

/**
 * SDK へ返す `answers`（質問文 → 答えの文字列）。複数選んだ答えは {@link ANSWER_SEPARATOR} でつなぎ、任せた問は {@link ENTRUSTED_ANSWER} を入れる。
 * 何も選ばれていない質問は入れない（空の答えを送らない）。
 */
function answersRecord(
  questions: readonly Question[],
  answers: readonly QuestionAnswer[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    questions.flatMap((question, index) => {
      const answer = answers[index]
      if (answer === undefined) {
        return []
      }
      if (answer.kind === "entrusted") {
        return [[question.text, ENTRUSTED_ANSWER] as const]
      }
      return answer.labels.length === 0
        ? []
        : [[question.text, answer.labels.join(ANSWER_SEPARATOR)] as const]
    }),
  )
}
