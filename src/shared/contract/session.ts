// セッションのコマンドの契約。
// 依頼の文面（`prompt` の `text`）と答えは会話の内容そのものなので、断る理由などに混ぜない。

import { z } from "zod"

import { characterPackNameSchema } from "../character-pack/character.ts"
import { EXPRESSIONS } from "../character-pack/expression.ts"
import { commandBase } from "../command.ts"
import { dateKeySchema } from "../diary/date-key.ts"
import { FRAME_ERROR_REASON } from "../frame-error-reason.ts"
import { MAX_SHOWN_WELCOME_GREETING_LENGTH } from "../recommendation/welcome-greeting.ts"
import { answerSchema } from "../session-driver/pending-ask.ts"
import { MAX_PROMPT_ATTACHMENTS } from "../session-driver/prompt-attachment.ts"
import { promptDocumentSchema } from "../session-driver/prompt-document.ts"
import {
  MAX_PROMPT_IMAGE_DATA_URL_LENGTH,
  MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH,
  parsePromptImage,
  parsePromptImageThumbnail,
} from "../session-driver/prompt-image.ts"
import { backgroundModelsSchema } from "../session/background-model.ts"
import { gearPreferenceChangeSchema } from "../session/gear-preference.ts"
import { replyTargetSchema } from "../session/reply-target.ts"
import { EFFORT_LEVELS, MODEL_ALIASES, PERMISSION_MODES } from "../session/run-setting-value.ts"
import { sessionDefaultSchema } from "../session/session-default.ts"
import { sessionIdSchema } from "../session/session-id.ts"
import { speakingPaceSchema } from "../session/speaking-pace.ts"

/**
 * 送った言葉をどう扱うか。
 * `aside-while-working` はメインのターンが走っているかバックグラウンドタスクが残っていれば補足メッセージに、`new-request` はいつも新しい依頼にする。
 */
const PROMPT_ROUTINGS = ["aside-while-working", "new-request"] as const satisfies readonly string[]

export type PromptRouting = (typeof PROMPT_ROUTINGS)[number]

/** 依頼として送れる文面の上限。送信のための素朴な上限であって、秘匿・検閲のためではない。 */
export const MAX_PROMPT_TEXT_LENGTH = 20_000

/** JSON が文面の1字（UTF-16 のコード単位）に使う最大のバイト数（`\uXXXX`）。 */
const MAX_JSON_BYTES_PER_CHARACTER = 6

/** 依頼1件に載せる貼り付けた文の件数の上限。字数の和の上限は `MAX_PROMPT_TEXT_LENGTH`。 */
export const MAX_PROMPT_PASTES = 100

/** 添付を件数の上限まで画像にした依頼が最大になる（文書はコピーを持たないぶん画像より小さい）。data URL は1字が1バイト。 */
const MAX_PROMPT_MESSAGE_BYTES =
  (MAX_PROMPT_IMAGE_DATA_URL_LENGTH + MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH) *
    MAX_PROMPT_ATTACHMENTS +
  // 文面
  MAX_PROMPT_TEXT_LENGTH * MAX_JSON_BYTES_PER_CHARACTER +
  // 貼り付けた文（字数の和が文面の上限まで）
  MAX_PROMPT_TEXT_LENGTH * MAX_JSON_BYTES_PER_CHARACTER

const MEBIBYTE = 1024 * 1024

/**
 * WebSocket で受け取るメッセージ1件の大きさ（バイト）。依頼の上限から導く。
 * `requiredBytes` は依頼1件の最大、`maxBytes` はそれを MiB 単位の2の冪へ切り上げた受信上限。
 */
export const SOCKET_MESSAGE_LIMIT = {
  requiredBytes: MAX_PROMPT_MESSAGE_BYTES,
  maxBytes: ceilToPowerOfTwoMebibytes(MAX_PROMPT_MESSAGE_BYTES),
} as const

/**
 * 依頼に添える画像1枚。原寸とコピーの対。
 * 上限が2つあるのは、2つの寿命が違うから（原寸は送った時点で手放し、記録に残るのはコピーだけ）。
 * 文字列のまま持ち、`{ mediaType, base64 }` へのほどきは渡す側が同じ関数で行う。
 */
const promptImageSchema = z.object({
  full: z
    .string()
    .max(MAX_PROMPT_IMAGE_DATA_URL_LENGTH)
    .refine((value) => parsePromptImage(value) !== undefined),
  thumbnail: z
    .string()
    .max(MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH)
    .refine((value) => parsePromptImageThumbnail(value) !== undefined),
})

/** 指した所つきで問いを送る送り方。作業は始めず、待ちのときにも補足メッセージになる。`target` が要る。 */
const ASK_ROUTING = "ask"

const promptBase = z
  .object({
    text: z
      .string()
      .max(MAX_PROMPT_TEXT_LENGTH)
      .refine((text) => text.trim() !== ""),
    // 添えないのが普通なので、field ごと省いた形も受け取って空に畳む（添付を知らない送り手から届いても弾かない）。
    images: z.array(promptImageSchema).max(MAX_PROMPT_ATTACHMENTS).readonly().default([]),
    documents: z.array(promptDocumentSchema).max(MAX_PROMPT_ATTACHMENTS).readonly().default([]),
    // 入力欄に貼り付けた文。`text` のどこが貼り付けかをサーバが照らすためのもの。
    pastes: z
      .array(z.string().max(MAX_PROMPT_TEXT_LENGTH))
      .max(MAX_PROMPT_PASTES)
      .refine(
        (pastes) =>
          pastes.reduce((total, paste) => total + paste.length, 0) <= MAX_PROMPT_TEXT_LENGTH,
      )
      .readonly()
      .optional(),
  })
  .refine(({ images, documents }) => images.length + documents.length <= MAX_PROMPT_ATTACHMENTS)

export const sessionContract = {
  /** 依頼を送る。 */
  prompt: commandBase.input(
    z.union([
      promptBase.extend({ routing: z.enum(PROMPT_ROUTINGS).default("new-request") }),
      promptBase.extend({ routing: z.literal(ASK_ROUTING), target: replyTargetSchema }),
    ]),
  ),
  /** いまのターンを中断する。 */
  interrupt: commandBase,
  /** 答え待ち（許可要求・質問）に答える。 */
  answer: commandBase.input(z.object({ id: z.string().min(1), answer: answerSchema })),
  setModel: commandBase.input(z.object({ model: z.enum(MODEL_ALIASES) })),
  /**
   * effort を切り替える。セッション限りで、サーバは `applyFlagSettings({ effortLevel })` で SDK へ渡し、受け付けられたら `effort-changed` を流す（効いたのを見届けた合図は別の `setting-confirmed`）。
   */
  setEffort: commandBase.input(z.object({ effort: z.enum(EFFORT_LEVELS) })),
  /** 許可モードを切り替える。SDK が受け付けたら `permission-mode-changed` を流す。 */
  setPermissionMode: commandBase.input(z.object({ mode: z.enum(PERMISSION_MODES) })),
  /**
   * キャラクターから話しかけてもらう。文面はここを通らず、押した事実だけが届く。
   * 送った文面はログにも記録にも残さないので、`prompt` とは別のコマンドにしてある。
   * 雑談のときだけ受ける（仕事のメインビューは記録を登録してレポートを出す面なので、キャラクターから始まるターンを混ぜない）。
   */
  nudge: commandBase.meta({
    chatOnly: FRAME_ERROR_REASON.nudgeOutsideChat,
    idleTurn: FRAME_ERROR_REASON.nudgeDuringTurn,
    restarts: false,
  }),
  /**
   * 画面が表示した迎えの挨拶の1行を、記録に登録するよう渡す。
   * 挨拶の文は札の名前を差し込んで画面が組むので、記録の文も画面から受け取る。
   * いまの挨拶から組めない文・挨拶を出していない間に届いた文は断る（`welcomeGreetingNotShown`）。
   */
  recordWelcomeGreeting: commandBase.input(
    z.object({
      text: z.string().min(1).max(MAX_SHOWN_WELCOME_GREETING_LENGTH),
      expression: z.enum(EXPRESSIONS),
    }),
  ),
  /** キャラクターパックを切り替える（駆動の起こし直し）。 */
  switchCharacter: commandBase
    .meta({ chatOnly: false, idleTurn: FRAME_ERROR_REASON.switchDuringTurn, restarts: true })
    .input(z.object({ name: characterPackNameSchema })),
  /**
   * 雑談モードへ入る／出る。駆動の起こし直しになる
   * （`systemPrompt` はセッションを起こすときに固定されるので、レポートの記法を外すには起こし直すしかない）。
   */
  setChatMode: commandBase
    .meta({
      chatOnly: false,
      idleTurn: FRAME_ERROR_REASON.chatModeSwitchDuringTurn,
      restarts: true,
    })
    .input(z.object({ chat: z.boolean() })),
  /**
   * 続きから始めるセッションを画面から選び直す。
   * 駆動の起こし直しで、変わるのは「どの transcript の続きから始めるか」だけ（キャラクターも雑談かどうかも、いま出しているまま）。
   * 綴りの通らないIDは契約で断り、知らないIDは受け手が新規に倒す。
   */
  switchSession: commandBase
    .meta({
      chatOnly: false,
      idleTurn: FRAME_ERROR_REASON.sessionSwitchDuringTurn,
      restarts: true,
    })
    .input(z.object({ sessionId: sessionIdSchema })),
  /**
   * 新しいセッションを起こす（切り替え画面の「＋ 新しいセッション」）。
   * 駆動の起こし直しで、キャラクターも雑談かどうかもいま出しているまま、続きを探さずに新規で起こす。
   */
  startNewSession: commandBase.meta({
    chatOnly: false,
    idleTurn: FRAME_ERROR_REASON.sessionSwitchDuringTurn,
    restarts: true,
  }),
  /**
   * 切り替え先の一覧のセッションにピンを挿す（`pinned` が true）か外す。
   * 切り替え（トグル）でなく目標の状態を渡すので、二度届いても同じ結果になる。起こし直さず、ターン中も受ける。
   * 一覧に無いセッションと、いまの作業ツリーのピンが上限に達しているときの挿しは受け手が断る。
   */
  setSessionPin: commandBase.input(z.object({ sessionId: sessionIdSchema, pinned: z.boolean() })),
  /**
   * 切り替え先の一覧のセッションに、利用者が打った題を付ける。起こし直さない。
   * 題の検査（`userSessionTitle`）と、いまのセッションのターン中・別のウィンドウで使用中の断りは受け手が持つ。
   */
  renameSession: commandBase.input(z.object({ sessionId: sessionIdSchema, title: z.string() })),
  /**
   * 成果の画面から送る、成果の日記書き。
   * 画面は日付（`YYYY-MM-DD`）だけを送り、依頼文はサーバがその日の成果を数え直して組む。
   * 会話のターン中・答え待ちでも受けるので `meta` では断らない（断るかどうかは受け手の中で見る）。
   */
  reflectAchievement: commandBase.input(z.object({ date: dateKeySchema })),
  /**
   * 新しいセッションの既定（モデル・effort・許可モード・図の既定・本文の組み方）のうち、利用者が変えた欄だけを覚える（帯の右端の歯車）。
   * いま動いているセッションには効かず、効くのは次に起こすときから。
   *
   * 運ぶのは変えた欄だけ。触っていない欄を画面の古い値で送ると、同じホームの別の tsukumo が書いた欄を戻す。
   * 「全部許す」は選択肢に無いので、届いても検証で落ちる（`SESSION_DEFAULT_PERMISSION_MODES`）。
   */
  setSessionDefault: commandBase.input(sessionDefaultSchema.partial()),
  /**
   * 裏方のモデル（おすすめ・迎えの一言と反応・雑談の記憶の整理・キャラクターの生成の4つの問い合わせ）のうち、変えた役だけを覚える（歯車）。
   * いま走っている問い合わせには効かず、効くのは次に起こす問い合わせから（役は `BackgroundModelRole`）。
   */
  setBackgroundModels: commandBase.input(backgroundModelsSchema.partial()),
  /**
   * 話しかける間合い（待ちの一言の間・進み具合の催促の黙りの間）のうち、変えた欄だけを覚える（歯車）。
   * 効くのは次に起こすセッションから。いま動いているセッションの時刻は変えない。
   */
  setSpeakingPace: commandBase.input(speakingPaceSchema.partial()),
  /**
   * 歯車の見た目と演出の設定を1欄だけ覚える（歯車）。
   * 1欄ずつ運ぶのは、別のページが古い値でほかの欄を上書きしないため。
   */
  setGearPreference: commandBase.input(gearPreferenceChangeSchema),
  /**
   * 覚えた3組（新しいセッションの既定・裏方のモデル・話しかける間合い）を `state.json` から読み直させる（設定の画面が見えるようになったとき）。
   * 同じホームの別の tsukumo が書いた値を、表示と次に起こす値にそろえる。状態と違う組だけがイベントで戻る。
   */
  refreshRememberedDefaults: commandBase,
}

function ceilToPowerOfTwoMebibytes(bytes: number): number {
  return 2 ** Math.ceil(Math.log2(bytes / MEBIBYTE)) * MEBIBYTE
}
