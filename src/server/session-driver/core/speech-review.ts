// `speak` の差し戻し。
// 範囲の外のフェーズの番号 → 新しい事実 → 語彙の順に判定し、最初に当たったもので差し戻す。
// 新しい事実の無い `speak` は、新しい事実が届くまで毎回差し戻す。
// その差し戻しの文は、バックグラウンドタスクが動いているかで分かれる。
// 「新しい事実」は文面ではなく、届いたもので決める:
// 利用者の依頼（`request` / `turn-started`）、ターンの頭（`session-info`）、委譲先の進みの差し込み（`progress-nudged`）、メインが呼んだ `speak` / `report` / `work_plan` 以外のツールの結果、バックグラウンドタスクの終わり（顔ぶれから消えた）。
//
// 判定の窓口は `speak` の handler だけ（`SpeechReview.judge`）。
// `SpeechReview.pass` が `speak-called` を同じ呼び出しの `tool-finished` まで預かり、`isError`（差し戻したら true）に従って描くか捨てるかを決める。
// SDK は handler の呼び出しと `assistant` メッセージの届く順を決めないので、結果（`tool_result`）が必ず handler より後に届くことだけを当てにしている。
//
// handler は、レーンへ預けた呼び出しのほかはサブエージェントとメインを見分けられないので、レーンでないサブエージェントの `speak` も判定に掛かる。
// そのうち `Agent` ツールの委譲先の `speak` は、変換が `speech` のまま出して `speak-called` にしないので、ここでは預からない。
// レーンの委譲先の `speak` はここに来ない（`CallReview.judgeSpeech` が語彙だけを見る）。
// 語彙の記録（差し戻しの `speech-rejected`・計測の `speech-counted`）は判定のたびに上書きする1枠に預け、預かった `speak-called` の `tool-finished` でだけ取り出す。
// 形の検査で落ちて handler に届かなかったメインの呼び出しと、同じ応答に並べた複数の `speak` では、別の呼び出しの預けを取り出しうる。

import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"
import type { GateRefusedEvent } from "../../../shared/session/session-event-gate.ts"
import {
  SPEECH_WORDING_REJECTION_REASONS,
  type SpeechCountedEvent,
  type SpeechRejectedEvent,
  type SpeechWordingRejectionReason,
} from "../../../shared/session/session-event-speech.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { DelegatedRange } from "../../../shared/session/work-plan.ts"
import {
  speechFieldNameRejectionText,
  speechForeignKanjiRejectionText,
  speechPlainWordRejectionText,
} from "../../report/core/rules/prose.ts"
import { reportFieldNamesInSpeech } from "../../report/core/rules/prose/field-name-find.ts"
import { foreignKanjiInSpeech } from "../../report/core/rules/prose/foreign-kanji-find.ts"
import {
  measuredWordSpellingsInSpeech,
  plainWordSpellingsInSpeech,
} from "../../report/core/rules/prose/plain-word-find.ts"
import { judgePhaseMention } from "../../work-plan/core/phase-mention.ts"

/** handler の判定。`rejected` の `text` はそのまま `speak` の戻り値になる。 */
export type SpeechVerdict =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly text: string }

/** handler に届いた `speak` の引数のうち、判定が読む分。 */
export type SpeechCall = {
  readonly text: string
  /** セリフが番号で言う委譲先のフェーズ。 */
  readonly phase?: number
}

export type SpeechReview = {
  /** 仕事モードの `speak` の handler から。 */
  readonly judge: (call: SpeechCall) => SpeechVerdict
  /**
   * 届いたイベントを流してよい並びに変える（メインのイベントだけを渡す）。
   * `speak-called` は同じ `toolUseId` の `tool-finished` まで預かり、`isError` でなければその直前に `speech` として出す。
   * `isError` で、直前の判定が語彙で差し戻していたら、`tool-finished` の直後に `speech-rejected` を出す。
   * 新しい事実の無さ・フェーズの番号で差し戻していたら、同じ位置に `gate-refused` を出す。
   * `isError` でなく、直前の判定が計測の段階の語を見つけていたら、`tool-finished` の直後に `speech-counted` を出す。
   * 預かったままターンが終わった呼び出し（結果の届かなかった呼び出し）は、`turn-finished` の直前に出す。
   */
  readonly pass: (event: SessionEvent) => readonly SessionEvent[]
}

/** 新しい事実の帳面（`CallReview` が1つだけ持つ）のうち、`speak` が読む口。 */
export type SpeechNews = {
  readonly hasNews: () => boolean
  /** いまの新しい事実の位置。呼び出しが届いた時点のものを `markDrawn` に返す。 */
  readonly position: () => number
  /** 渡した位置までの新しい事実を使い切ったことにする。それより後に届いたものは残る。 */
  readonly markDrawn: (position: number) => void
  /** バックグラウンドタスクが1件以上動いているか。差し戻しの文を分ける。 */
  readonly backgroundRunning: () => boolean
}

const SPEAK_DRAWN = { kind: "speak-drawn" } as const satisfies SessionEvent

const ACCEPTED = { kind: "accepted" } as const satisfies SpeechVerdict

type SpeakCalled = Extract<SessionEvent, { readonly kind: "speak-called" }>

/** 判定が `tool-finished` まで預ける記録。`none` は語彙で差し戻さず、計測の段階の語も無かった判定。 */
type HeldRecord =
  | { readonly kind: "none" }
  | SpeechRejectedEvent
  | SpeechCountedEvent
  | GateRefusedEvent

const NO_RECORD = { kind: "none" } as const satisfies HeldRecord

type Decision = { readonly verdict: SpeechVerdict; readonly record: HeldRecord }

type WordingCheck = {
  readonly find: (text: string) => readonly string[]
  readonly rejectionText: (found: readonly string[]) => string
}

/** 語彙の検査。`SPEECH_WORDING_REJECTION_REASONS` の順に見て、最初に当たった理由で差し戻す。 */
const WORDING_CHECKS = {
  "plain-word": { find: plainWordSpellingsInSpeech, rejectionText: speechPlainWordRejectionText },
  "field-name-in-speech": {
    find: reportFieldNamesInSpeech,
    rejectionText: speechFieldNameRejectionText,
  },
  "foreign-kanji": { find: foreignKanjiInSpeech, rejectionText: speechForeignKanjiRejectionText },
} as const satisfies Record<SpeechWordingRejectionReason, WordingCheck>

/**
 * {@link SpeechReview} を1つ作る。セッション1つに1つ。
 * `delegatedRange` は `phase` のある判定のたびに呼び、いまの委譲先のフェーズの範囲を読む。
 * `userWords` は語彙の判定のたびに呼び、利用者が登録した語を計測の段階の照合に足す。
 */
export function createSpeechReview(
  news: SpeechNews,
  delegatedRange: () => DelegatedRange,
  userWords: () => readonly UserPlainWordSpelling[],
): SpeechReview {
  // 同じ応答に並べたツールの結果が `speak` の結果より先に届いても、その新しい事実を使い切らないよう、呼び出しが届いた時点の位置を持つ。
  let held: readonly { readonly call: SpeakCalled; readonly position: number }[] = []
  let heldRecord: HeldRecord = NO_RECORD

  const decide = ({ text, phase }: SpeechCall): Decision => {
    const mention = phase === undefined ? ACCEPTED : judgePhaseMention(delegatedRange(), phase)
    if (mention.kind === "rejected") {
      return { verdict: mention, record: speakRefusal("phase-mention") }
    }
    if (!news.hasNews()) {
      return {
        verdict: { kind: "rejected", text: nothingNewRejectionText(news.backgroundRunning()) },
        record: speakRefusal("nothing-new"),
      }
    }
    return judgeSpeechWording(text, userWords())
  }

  return {
    judge: (call) => {
      const { verdict, record } = decide(call)
      heldRecord = record
      return verdict
    },
    pass: (event) => {
      switch (event.kind) {
        case "speak-called":
          held = [...held, { call: event, position: news.position() }]
          return []
        case "tool-finished": {
          const entry = held.find((candidate) => candidate.call.toolUseId === event.toolUseId)
          if (entry === undefined) {
            return [event]
          }
          held = held.filter((candidate) => candidate !== entry)
          const record = heldRecord
          heldRecord = NO_RECORD
          if (event.isError) {
            return record.kind === "speech-rejected" || record.kind === "gate-refused"
              ? [event, record]
              : [event]
          }
          news.markDrawn(entry.position)
          return [
            entry.call.speech,
            SPEAK_DRAWN,
            event,
            ...(record.kind === "speech-counted" ? [record] : []),
          ]
        }
        case "turn-finished": {
          const unsettled = held.flatMap(({ call }) => [call.speech, SPEAK_DRAWN])
          held = []
          heldRecord = NO_RECORD
          return [...unsettled, event]
        }
        default:
          return [event]
      }
    },
  }
}

/** 語彙の検査で最初に当たった理由の差し戻しと、その記録。通すなら計測の段階の項目名の記録。文面は記録に写さない。 */
export function judgeSpeechWording(
  text: string,
  userWords: readonly UserPlainWordSpelling[],
): Decision {
  for (const reason of SPEECH_WORDING_REJECTION_REASONS) {
    const check = WORDING_CHECKS[reason]
    const found = check.find(text)
    if (found.length > 0) {
      return {
        verdict: { kind: "rejected", text: check.rejectionText(found) },
        record: {
          kind: "speech-rejected",
          reason,
          plainWordSpellings: reason === "plain-word" ? found : [],
        },
      }
    }
  }
  const measured = measuredWordSpellingsInSpeech(text, userWords)
  return {
    verdict: ACCEPTED,
    record:
      measured.length === 0
        ? NO_RECORD
        : { kind: "speech-counted", measuredWordSpellings: measured },
  }
}

function speakRefusal(reason: string): GateRefusedEvent {
  return { kind: "gate-refused", source: "speak", reason, role: "main", mode: "reject" }
}

/**
 * 新しい事実の無い `speak` を差し戻すときの戻り値。固定の文面だけで、モデルが書いたセリフも画面の状態も写さない。
 * 委譲先も受け取るので、バックグラウンドが動いていても「次のツール」を先に言う（ターンの終了だけだと作業の途中で終わる）。
 */
function nothingNewRejectionText(backgroundRunning: boolean): string {
  const waiting = backgroundRunning
    ? "バックグラウンドタスクの完了の知らせを待つだけなら、`speak` も `report` も呼ばず、" +
      "何も書かずにターンを終了すること。"
    : ""
  return (
    "直前のセリフのあと、新しい依頼もツールの結果もバックグラウンドタスクの完了も届いていないので、" +
    "このセリフは画面に出していない。作業が残っているなら、`speak` を挟まず次のツールを呼ぶこと。" +
    waiting +
    "言い回しを変更して呼び直さないこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"
  )
}
