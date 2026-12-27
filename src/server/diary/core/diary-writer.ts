// 振り返り1回ぶんの書き手。
// 材料を集め、会話とは別の使い捨ての `query()` に書かせ、受け取ったものを「書けた／書けなかった」に畳む。
//
// 決して reject しない（起こせない・中断・時間切れはどれも「書けなかった」に落ちる）。
// 書けたときの `diary-written` は窓口（`createDiaryIntake`）が流すので、ここはそれが流れなかったときだけ `diary-failed` を流す（二重に流さない）。
//
// 材料も日記も会話の内容に当たる。ログには出さず、日記の段落を保存する口のほかへは書かない。

import type { CharacterPackName } from "../../../shared/character-pack/character-pack-name.ts"
import type { ExpressionChoice } from "../../../shared/character-pack/expression-choice.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import {
  createDiaryIntake,
  type DiaryDayTask,
  type DiaryIntake,
  type SaveDiaryParagraph,
} from "./diary-tool.ts"

/** 120 秒で諦める（仮）。 */
const DIARY_WRITE_TIMEOUT_MS = 120_000

/** 日記を書く役目の短い指示（人格のあとに続ける）。 */
const DIARY_WRITER_INSTRUCTION =
  "あなたはいま、成果の日記書きの役目だけを持つ。diary ツールを1回呼んだら終わり。ほかの文は書かない。日記の本文も人格の「口調」の節（一人称・語尾・例）のとおりに書き、日記や独白の調子に引かれて節に無い語尾を足さない。"

/** 振り返り1回ぶんの材料。 */
export type DiaryWriteRequest = {
  readonly date: DateKey
  readonly doneTasks: readonly DiaryDayTask[]
  /** 依頼文。 */
  readonly requestText: string
  /** 会話のいまのモデル（分からなければ呼び出し側が既定へ畳んで渡す）。 */
  readonly model: string
}

/**
 * 書く時点のパックと環境。
 * 呼ぶたびに読み直す（キャラクターを切り替えたあとの振り返りは、切り替えたあとのパックで書く）。
 */
export type DiaryWriterContext = {
  /** 人格（`persona.md` の全文。雑談で覚えたことの節も含む）。無ければ空文字列。 */
  readonly persona: string
  readonly expressions: readonly ExpressionChoice[]
  /** 書いたときのパック（ディレクトリ名と表示名）。 */
  readonly writer: { readonly pack: CharacterPackName; readonly name: string }
  /** claude の作業先（会話と同じ）。 */
  readonly cwd: string
  /** 子プロセスへ引き継ぐ環境変数（会話と同じ）。 */
  readonly env: Readonly<Record<string, string | undefined>>
}

/** 書き手。1回の振り返りを進め、イベントを流す。`signal` が中断されたら待たずに諦める。 */
export type DiaryWriter = (
  request: DiaryWriteRequest,
  onEvent: (event: SessionEvent) => void,
  signal: AbortSignal,
) => Promise<void>

/**
 * 書き手の出どころ。
 *
 * - `dont-write`: 起こさない（疑似セッション。claude を起こさない）
 * - `write`: その場で書かせる
 */
export type DiaryWriterSource =
  | { readonly kind: "dont-write" }
  | { readonly kind: "write"; readonly write: DiaryWriter }

/** 日記を書かせる `query()` に渡すもの。 */
export type DiaryQueryRequest = {
  readonly systemPrompt: string
  readonly prompt: string
  readonly model: string
  readonly cwd: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly expressions: readonly ExpressionChoice[]
}

/** {@link DiaryWriter} に外の世界から渡すもの（配線が渡す）。 */
export type DiaryWriterPorts = {
  /** 書いた時刻（エポックミリ秒）。 */
  readonly now: () => number
  /** 1段落を保存する口。 */
  readonly save: SaveDiaryParagraph
  /** 書く時点のパックと環境。まだ1回もパックが決まっていなければ undefined（「書けなかった」に畳む）。 */
  readonly readContext: () => DiaryWriterContext | undefined
  /** 使い捨ての `query()`。 */
  readonly query: (
    request: DiaryQueryRequest,
    intake: DiaryIntake,
    onEvent: (event: SessionEvent) => void,
    signal: AbortSignal,
  ) => Promise<void>
}

/** {@link DiaryWriter} を1つ作る。呼ぶたびに窓口（`DiaryIntake`）を1つ作る（窓口が「いま書く日」を覚えたり忘れたりしない）。 */
export function createDiaryWriter(ports: DiaryWriterPorts): DiaryWriter {
  return async (request, onEvent, callerSignal) => {
    const context = ports.readContext()
    if (context === undefined) {
      onEvent({ kind: "diary-failed", date: request.date })
      return
    }

    const timeoutSignal = AbortSignal.timeout(DIARY_WRITE_TIMEOUT_MS)
    const signal = AbortSignal.any([callerSignal, timeoutSignal])

    let written = false
    const intake = createDiaryIntake(
      { date: request.date, doneTasks: request.doneTasks },
      context.writer,
      ports.now,
      ports.save,
      (event) => {
        if (event.kind === "diary-written") {
          written = true
        }
        onEvent(event)
      },
    )

    try {
      await ports.query(
        {
          systemPrompt: diarySystemPrompt(context.persona),
          prompt: request.requestText,
          model: request.model,
          cwd: context.cwd,
          env: context.env,
          expressions: context.expressions,
        },
        intake,
        onEvent,
        signal,
      )
    } catch {
      // 起こせない・中断・API の失敗。理由はどれも「書けなかった」に落ちるだけなので分けない。
    }

    if (!written) {
      onEvent({ kind: "diary-failed", date: request.date })
    }
  }
}

/**
 * `systemPrompt` を文字列で丸ごと置き換える（Claude Code の既定の指示文も CLAUDE.md も載らない）。
 * 人格が空のパックは、書く役目の指示だけで起こす。
 */
function diarySystemPrompt(persona: string): string {
  return [persona, DIARY_WRITER_INSTRUCTION].filter((part) => part.trim() !== "").join("\n\n")
}
