// transcript のメッセージ列から、画面の履歴（内部イベント）を組み直す。SDK を呼ばない純粋な部分だけをここに置く。
//
// 読み直す先は claude 自身が書いた transcript（正典）で、tsukumo 側にキャッシュもスナップショットも作らない。
// transcript に残らない入力の種類とターンの終わり方だけは、入力の記録（`InputLedger`）から引く。
// ここを通るのは会話の内容そのものなので、ログにもファイルにも出さない。

import { isPlainObject } from "remeda"

import type { Expression } from "../../../../shared/character-pack/expression.ts"
import {
  isPromptDocumentName,
  PROMPT_DOCUMENT_FORMAT_LABEL,
  type PromptDocument,
  type RecordedPromptDocument,
  recordedPromptDocument,
} from "../../../../shared/session-driver/prompt-document.ts"
import { parsePromptImage } from "../../../../shared/session-driver/prompt-image.ts"
import type { TurnOutcome } from "../../../../shared/session-driver/turn-failure.ts"
import type { ReplyTarget, ReplyTargetKey } from "../../../../shared/session/reply-target.ts"
import type { RestoredEvent, SessionEvent } from "../../../../shared/session/session-event.ts"
import { nonBlankString } from "../../../../shared/utils/non-blank-string.ts"
import { asideReadingOf } from "../aside-prompt.ts"
import { createCallReview } from "../call-review.ts"
import { isDenialNoticePrompt } from "../denial-grant.ts"
import { toSessionEvents } from "../message/sdk-message.ts"
import { withoutPastedContent } from "../pasted-content.ts"
import { isProgressNudgePrompt } from "../progress-nudge.ts"
import type { InputLedger, LedgeredInputKind, LedgeredTurn } from "./input-ledger.ts"

/**
 * 記録に終わり方の無いターンの終わり方。transcript には `result`（ターンの終わり）が残らない。
 * 完了（`completed`）に倒すのは、失敗の印を出すより「終わったこと」を伝えるほうが画面の意味に合うため（進行中に見えると入力欄が中断ボタンのまま止まる）。
 */
const UNLEDGERED_TURN_OUTCOME: TurnOutcome = { kind: "completed" }

/**
 * transcript のメッセージ列を内部イベントに変える（メインビューのやり取りと吹き出しのセリフを組み直すため）。
 * メッセージ1件の形は SDK のイベントとほぼ同じなので、変換の本体は {@link toSessionEvents} に任せ、ここが足すのは transcript には残らないものだけ:
 *
 * - 委譲先の返却（`origin.handback` が真の `user` メッセージ）: 依頼にもイベントにもしない（`phase_result` で進んだ帯は戻さない）
 * - 利用者の依頼（`request`）と脇の話（`aside`）: 欄で利用者の入力と分かる `user` のテキストブロックから起こす（{@link requestText}）。
 *   依頼・脇の話・進みの差し込みのどれかは、メッセージの `uuid` で記録を引いて決め、記録に無ければ包み（`asideReadingOf`・`isProgressNudgePrompt`）で見分ける。
 *   添えてあった画像の原寸は `promptImages` に載せる（{@link restoredPromptImages}）。
 *   文書は中身を落とし、名前・種類・大きさだけをイベントの `documents` に載せる（{@link restoredPromptDocuments}）
 * - 続きのターンの始まり（`turn-resumed`）: バックグラウンドタスクの知らせの `user` メッセージと、進みの差し込みから起こす。差し込みは依頼にしない
 * - 走っているターンが途中で取り込んだ入力（{@link isQueuedInput}）: 依頼・脇の話はそのまま起こし、進みの差し込み・拒否の知らせは出来事にしない
 * - ターンの境目（`turn-finished`）: `result` が残らないので、次の依頼・脇の話・続きのターンの手前と並びの末尾で区切る（{@link boundedTurns}）。時刻は直前の出来事のものを引き継ぐ
 *
 * 出来事ごとの時刻は、元のメッセージの `timestamp`（読めなければ `unknown`）。
 * 読めない出来事の時刻は推し量らない。
 *
 * 差し戻された `speak` / `report` / `work_plan` の呼び出しも transcript には残るので、動いているときと同じく差し戻し（`CallReview.pass`）に通して落とす。
 *
 * 壊れた要素は {@link toSessionEvents} が空の並びに倒すので、読めたものだけが残る。
 */
export function toRestoredEvents(
  messages: unknown,
  expressions: readonly Expression[],
  ledger: InputLedger,
): readonly RestoredEvent[] {
  if (!Array.isArray(messages)) {
    return []
  }

  const steps = messages.flatMap((message): readonly RestoringStep[] => {
    const time = messageTime(message)
    const uuid = messageUuid(message)
    const turn = uuid === undefined ? undefined : ledger.turnOf(uuid)
    const queued = isQueuedInput(message)
    return restoredMessageEvents(message, expressions, ledger).map((event) => ({
      event,
      time,
      turn,
      queued,
      promptImages: isTurnOpening(event) ? restoredPromptImages(message) : [],
    }))
  })
  return passThrough(boundedTurns(steps), createCallReview().pass)
}

export function restoredMessageEvents(
  message: unknown,
  expressions: readonly Expression[],
  ledger: InputLedger,
): readonly SessionEvent[] {
  if (isHandback(message)) {
    return []
  }
  if (isTaskNotification(message)) {
    return [{ kind: "turn-resumed" }]
  }
  const text = requestText(message)
  if (text === undefined) {
    return toSessionEvents(message, expressions)
  }
  // 添えてあった画像は `images` に載せない（棚の id がまだ無い）。原寸は `RestoredEvent.promptImages` で別に運ぶ。
  // 文書は格納先を持たないので、札だけを `documents` に直接載せる。
  const uuid = messageUuid(message)
  const ledgered = uuid === undefined ? undefined : ledger.inputOf(uuid)
  switch (ledgered?.kind ?? kindByWrapping(text)) {
    case "progress-nudge":
    case "denial-notice":
      return isQueuedInput(message) ? [] : [{ kind: "turn-resumed" }]
    case "aside": {
      const reading = asideReadingOf(text)
      const key = ledgered?.target
      return [
        {
          kind: "aside",
          text: withoutPastedContent(reading?.text ?? text),
          images: [],
          documents: restoredPromptDocuments(message),
          ...(reading?.targetParts === undefined || key === undefined
            ? {}
            : { target: restoredTarget(reading.targetParts, key) }),
        },
      ]
    }
    case "request":
      return [
        {
          kind: "request",
          text: withoutPastedContent(text),
          images: [],
          documents: restoredPromptDocuments(message),
        },
      ]
    case "resent-request":
      return [
        {
          kind: "request",
          text: withoutPastedContent(text),
          images: [],
          documents: [],
          resent: true,
        },
      ]
  }
}

/**
 * 指した所を、字（包みの行）と鍵（記録）から戻す。鍵が無ければ戻さない。
 * 字が2つのときは、行を指していれば（鍵に `rowIndex` があれば）部品と行、なければ節と部品。
 */
function restoredTarget(parts: readonly string[], key: ReplyTargetKey): ReplyTarget {
  const [first = "", second, third] = parts
  if (third !== undefined && second !== undefined) {
    return { label: { section: first, component: second, row: third }, key }
  }
  if (second !== undefined) {
    return key.rowIndex === undefined
      ? { label: { section: first, component: second }, key }
      : { label: { component: first, row: second }, key }
  }
  return { label: { component: first }, key }
}

/**
 * 組み直しの途中の出来事1件。`turn` は元のメッセージの uuid で記録から引いたターン。
 * `queued` は元のメッセージが走っているターンの取り込んだ入力（{@link isQueuedInput}）か。
 */
type RestoringStep = RestoredEvent & { readonly turn?: LedgeredTurn; readonly queued: boolean }

/**
 * ターンの境目に `turn-finished` を挟む。
 * 最初の依頼より前には閉じるターンも、続きを始めるターンも無い。
 * 走っているターンが取り込んだ入力と、記録で同じターンと分かる入力（ターンの途中で送った脇の話）の手前には挟まない。
 * 終わり方はそのターンで記録から引けたもので、引けなければ {@link UNLEDGERED_TURN_OUTCOME}。
 * ターンの頭でない脇の話を起こしたターンの終わりには `asideConsumed` を立てる。
 */
function boundedTurns(steps: readonly RestoringStep[]): readonly RestoredEvent[] {
  let started = false
  let current: LedgeredTurn | undefined = undefined
  let asideConsumed = false
  let lastTime: RestoredEvent["time"] = UNKNOWN_TIME
  const finished = (time: RestoredEvent["time"]): RestoredEvent => ({
    event: {
      kind: "turn-finished",
      outcome: current?.outcome ?? UNLEDGERED_TURN_OUTCOME,
      ...(asideConsumed && { asideConsumed }),
    },
    time,
    promptImages: [],
  })

  const bounded = steps.flatMap(
    ({ event, time, turn, queued, promptImages }): readonly RestoredEvent[] => {
      const opening = isTurnOpening(event)
      const resumed = event.kind === "turn-resumed"
      if (!started) {
        if (resumed) {
          return []
        }
        lastTime = time
        if (opening) {
          started = true
          current = turn
        }
        return [{ event, time, promptImages }]
      }
      const boundary = !queued && (opening || resumed) && (turn === undefined || turn !== current)
      const closing = boundary ? [finished(lastTime)] : []
      asideConsumed = !boundary && (asideConsumed || event.kind === "aside")
      if (boundary || current === undefined) {
        current = turn
      }
      lastTime = time
      return [...closing, { event, time, promptImages }]
    },
  )
  return started ? [...bounded, finished(lastTime)] : bounded
}

/** 記録の無い入力の種類を、本文の包みで見分ける（記録の無い古いセッションと、記録に無い uuid）。 */
function kindByWrapping(text: string): LedgeredInputKind {
  if (isProgressNudgePrompt(text)) {
    return "progress-nudge"
  }
  if (isDenialNoticePrompt(text)) {
    return "denial-notice"
  }
  return asideReadingOf(text) === undefined ? "request" : "aside"
}

function messageUuid(message: unknown): string | undefined {
  return isPlainObject(message) && typeof message.uuid === "string" ? message.uuid : undefined
}

/** 委譲先の返却か。`origin.handback` が真の `user` メッセージ。 */
function isHandback(message: unknown): boolean {
  return (
    isPlainObject(message) &&
    message.type === "user" &&
    isPlainObject(message.origin) &&
    message.origin.handback === true
  )
}

/** 差し戻しの1フェーズを通す。通ったあとの出来事は、元の出来事の時刻を引き継ぐ。差し戻しの記録（`report-rejected`・`speech-rejected`）は使われ方の記録の口なので、復元では出さない。 */
function passThrough(
  events: readonly RestoredEvent[],
  pass: (event: SessionEvent) => readonly SessionEvent[],
): readonly RestoredEvent[] {
  return events.flatMap(({ event, time, promptImages }) =>
    pass(event)
      .filter(
        (passed) =>
          passed.kind !== "report-rejected" &&
          passed.kind !== "speech-rejected" &&
          passed.kind !== "gate-refused",
      )
      .map((passed) => ({
        event: passed,
        time,
        promptImages: isTurnOpening(passed) ? promptImages : [],
      })),
  )
}

function isTurnOpening(event: SessionEvent): boolean {
  return event.kind === "request" || event.kind === "aside"
}

/**
 * バックグラウンドタスクの知らせの `user` メッセージか（`origin.kind` が `task-notification`）。本文は見ない。
 * claude はこれを受けて依頼なしで続きのターンを始めるので、組み直しではここで続きのターン（`turn-resumed`）を区切る。
 * `origin` の無い古い形の知らせは続きのターンにならない（実測: 881 件の transcript の知らせはすべて `origin` を持つ）。
 */
function isTaskNotification(message: unknown): boolean {
  return (
    isPlainObject(message) &&
    message.type === "user" &&
    isPlainObject(message.origin) &&
    message.origin.kind === "task-notification"
  )
}

/**
 * 走っているターンが途中で取り込んだ入力の行か。
 * transcript では `queued_command` の `attachment` の行だが、`getSessionMessages` は送った uuid と `isQueuedCommand` を持つ `user` の行にして返す（実測）。
 * 時刻は取り込んだ時点の行のもので、積んだ時刻は返らない。
 */
function isQueuedInput(message: unknown): boolean {
  return isPlainObject(message) && message.type === "user" && message.isQueuedCommand === true
}

const UNKNOWN_TIME: RestoredEvent["time"] = { kind: "unknown" }

/**
 * メッセージの `timestamp`（ISO 8601）を読む。無い・読めない綴りは `unknown`。
 * `timestamp` は `SessionMessage` の型には無いが、`getSessionMessages` が transcript の各行のものを載せて返す（実測）。
 */
function messageTime(message: unknown): RestoredEvent["time"] {
  if (!isPlainObject(message) || typeof message.timestamp !== "string") {
    return UNKNOWN_TIME
  }
  try {
    return { kind: "known", at: Temporal.Instant.from(message.timestamp).epochMilliseconds }
  } catch {
    // 時刻として読めない記録は UNKNOWN_TIME として扱う
    return UNKNOWN_TIME
  }
}

/**
 * `user` のメッセージから利用者の依頼の文面を取り出す。依頼でなければ undefined を返し、呼び出し側が {@link toSessionEvents} 側の変換に回す。
 * 見分けるのはメッセージの欄で、本文のタグは削らない（利用者が同じ名前のタグを打っても文面が残る）。
 *
 * - ツールの結果（`tool_result`）は依頼ではない
 * - `origin` がある: `kind` が `human` のものだけが依頼。駆動は送る依頼に `human` を付ける。
 *   ほかは利用者の入力ではない（実測: `task-notification`・`peer`）。
 *   未知の `kind` も依頼にしないので、SDK が `human` の別名を足すとその依頼は組み直しから落ちる（仕掛けの文面が依頼に出るより害が小さい）
 * - `origin` が無い（駆動が印を付ける前の古い記録）: `is_meta` が真のものは仕掛けが差し込んだもの
 *   （実測: 別のエージェントからの伝言、文脈を畳んだあとの要約）で、依頼ではない
 * - `isCompletedLocalCommand` は SDK がローカルコマンドの行とその出力の両方に付ける。
 *   欄では2つを分けられないので、スラッシュコマンドの形に畳めるものだけを依頼にし、出力（`<local-command-stdout>` など）は依頼にしない
 *
 * 欄が無く見分けられずに依頼に出るのは、CLI の `!` で打った `<bash-input>`・`<bash-stdout>` だけ。
 */
function requestText(message: unknown): string | undefined {
  if (!isPlainObject(message) || !isUserInput(message)) {
    return undefined
  }
  const raw = userRawText(message)?.trim()
  if (raw === undefined) {
    return undefined
  }
  return message.isCompletedLocalCommand === true
    ? slashCommandLine(raw)
    : nonBlankString(slashCommandLine(raw) ?? raw)
}

function isUserInput(message: Readonly<Record<string, unknown>>): boolean {
  if (message.origin !== undefined) {
    return isPlainObject(message.origin) && message.origin.kind === "human"
  }
  return message.is_meta !== true
}

/** `user` のメッセージの生のテキスト。`user` でない・ツールの結果を含むメッセージは undefined。 */
function userRawText(message: unknown): string | undefined {
  if (!isPlainObject(message) || message.type !== "user" || !isPlainObject(message.message)) {
    return undefined
  }
  const content = message.message.content
  if (typeof content === "string") {
    return content
  }
  if (!Array.isArray(content) || content.some((block) => isToolResultBlock(block))) {
    return undefined
  }
  return content.map((block) => textBlock(block)).join("\n")
}

/**
 * `user` のメッセージに添えてあった画像を、原寸の data URL にして並びのまま返す。
 * 駆動は画像を `{ type: "image", source: { type: "base64", media_type, data } }` で渡し、claude はそのまま transcript に書く。
 * 形の違うもの・受け付けない種類・大きすぎるものは落とす（依頼として送れなかった画像は戻さない）。
 */
function restoredPromptImages(message: unknown): readonly string[] {
  if (!isPlainObject(message) || !isPlainObject(message.message)) {
    return []
  }
  const content = message.message.content
  if (!Array.isArray(content)) {
    return []
  }
  return content.flatMap((block): readonly string[] => {
    if (!isPlainObject(block) || block.type !== "image" || !isPlainObject(block.source)) {
      return []
    }
    const { type, media_type: mediaType, data } = block.source
    if (type !== "base64" || typeof mediaType !== "string" || typeof data !== "string") {
      return []
    }
    const dataUrl = `data:${mediaType};base64,${data}`
    return parsePromptImage(dataUrl) === undefined ? [] : [dataUrl]
  })
}

/**
 * `user` のメッセージに添えてあった文書を、記録に載せる形（名前・種類・大きさ）にして並びのまま返す。
 * 駆動は文書を `{ type: "document", source, title }` で渡し、claude はそのまま transcript に書く。
 * `source` は PDF が `{ type: "base64", media_type: "application/pdf", data }`、テキストが `{ type: "text", data }`。
 * 上限と NUL は確かめない（記録は中身を持たないので、モデルが受け取ったものをそのまま札にする）。
 */
function restoredPromptDocuments(message: unknown): readonly RecordedPromptDocument[] {
  if (!isPlainObject(message) || !isPlainObject(message.message)) {
    return []
  }
  const content = message.message.content
  if (!Array.isArray(content)) {
    return []
  }
  return content.flatMap((block): readonly RecordedPromptDocument[] => {
    if (!isPlainObject(block) || block.type !== "document" || !isPlainObject(block.source)) {
      return []
    }
    const { type, media_type: mediaType, data } = block.source
    if (typeof data !== "string") {
      return []
    }
    const title = block.title
    if (type === "base64" && mediaType === "application/pdf") {
      return [
        recordedPromptDocument({
          format: "pdf",
          name: documentName(title, "pdf"),
          data: `data:${mediaType};base64,${data}`,
        }),
      ]
    }
    if (type === "text") {
      return [
        recordedPromptDocument({ format: "text", name: documentName(title, "text"), text: data }),
      ]
    }
    return []
  })
}

/** `title` が名前として使えなければ（無い・空・長すぎる）、種類の語を名前にする。 */
function documentName(title: unknown, format: PromptDocument["format"]): string {
  return isPromptDocumentName(title) ? title : PROMPT_DOCUMENT_FORMAT_LABEL[format]
}

function isToolResultBlock(block: unknown): boolean {
  return isPlainObject(block) && block.type === "tool_result"
}

function textBlock(block: unknown): string {
  return isPlainObject(block) && block.type === "text" && typeof block.text === "string"
    ? block.text
    : ""
}

const COMMAND_TAG = /<(command-name|command-message|command-args)>[\s\S]*?<\/\1>/g
const COMMAND_NAME_TAG = /<command-name>([\s\S]*?)<\/command-name>/
const COMMAND_ARGS_TAG = /<command-args>([\s\S]*?)<\/command-args>/

/**
 * SDK が展開したスラッシュコマンド（`<command-name>` / `<command-message>` / `<command-args>` の3タグ。並びと `<command-message>` の有無は入り方によって違う）を、入力欄から打ったときと同じ `/<name> <args>` の1行に畳む。
 * `<command-message>` は `<command-name>` と同じ名前の重複なので落とす。
 *
 * メッセージ全体がこれらのタグだけで出来ているときだけ畳む。
 * `<command-name>` が無い・タグの外に字があるときは undefined。
 */
function slashCommandLine(text: string): string | undefined {
  const name = text.match(COMMAND_NAME_TAG)?.[1]
  if (name === undefined || text.replace(COMMAND_TAG, "").trim() !== "") {
    return undefined
  }

  const args = text.match(COMMAND_ARGS_TAG)?.[1]?.trim()
  return args === undefined || args === "" ? name : `${name} ${args}`
}
