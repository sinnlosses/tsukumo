// セッションの記録（`SessionRecord`）と、記録が持つ時刻・ツールの進みの型。記録の集計期間と、記録に入れる失敗の出力の長さの上限もここ。

import type { Expression } from "../character-pack/expression.ts"
import type { ReactionKind } from "../recommendation/reaction.ts"
import type { A2uiWrittenComponent } from "../report/a2ui-report-catalog.ts"
import type { KeyFigures } from "../report/report-block-comparison.ts"
import type { ReportChangeSummary } from "../report/report-change-summary.ts"
import type { ReportCheck } from "../report/report-check.ts"
import type { ReportImageSize, UnshelvedImage } from "../report/report-image.ts"
import type { ReportMap } from "../report/report-map.ts"
import type { ReportTask } from "../report/report-task.ts"
import type { ReportVerification } from "../report/report-verification.ts"
import type { RecordedPromptDocument } from "../session-driver/prompt-document.ts"
import type { RecordedPromptImage } from "../session-driver/prompt-image.ts"
import type { QuestionBrief } from "../session-driver/question-brief.ts"
import type { Question, QuestionAnswer } from "../session-driver/question.ts"
import type { TurnFailure } from "../session-driver/turn-failure.ts"
import type { ClippedText } from "../utils/clip-text.ts"
import type { Lane } from "./lane.ts"
import type { ReplyTarget } from "./reply-target.ts"
import type { SessionRemaining } from "./session-digest.ts"
import type { ReportWaitingLine } from "./session-event-report.ts"
import type { SessionId } from "./session-id.ts"
import type { PlannedWorkPlan, WorkPlan, WorkPlanClosing } from "./work-plan.ts"

/**
 * メインビューに残す記録の集計期間（直近何ターンぶんを持ち続けるか）。常駐プロセスが動き続ける以上、記録自体も無限に増やさない。
 * `work` は `MAX_MAIN_VIEW_TURNS` の導出元。
 * 雑談の1ターンはセリフ1〜2件で軽く、仕事と同じ往復数では会話として短すぎるため、雑談だけ多く持つ。
 */
export const MAX_SESSION_STATE_TURNS = {
  work: 20,
  chat: 100,
} satisfies Record<"work" | "chat", number>

/** 依頼の手順で読めるツールの文面の上限（字数）。記録に入れる失敗の出力も、画面の切り詰めもこれで切る。 */
export const MAX_TOOL_TEXT_LENGTH = 8000

/**
 * ツールの実行がどこまで進んだか。結果が届くまでは `running` で、届いたら `finished` に
 * 結果を持つ（結果の無い `finished` も、結果のある `running` も起きない）。
 * 成功した結果の本文は持たない。失敗した出力は先頭 {@link MAX_TOOL_TEXT_LENGTH} 字と落とした字数だけ持つ。
 */
export type ToolRunStatus =
  | { readonly kind: "running" }
  | {
      readonly kind: "finished"
      /** 終わった時刻（{@link RecordTime}）。復元で読み戻したときの扱いはそちらを参照。 */
      readonly finishedAt: RecordTime
      readonly result:
        | { readonly kind: "succeeded" }
        | { readonly kind: "failed"; readonly output: ClippedText }
    }

/**
 * バックグラウンドで走らせた Bash（`run_in_background` が true）が走り終えたか。
 * その tool_result は起動を受け付けた時点で届くので、走り終えた時刻は `background-tool-finished` が届いた時刻にする。
 *
 * - `foreground`: バックグラウンドで走らせていない
 * - `awaiting`: 完了の知らせがまだ届いていない
 * - `notified`: 完了の知らせが届いた。`at` はその時刻
 */
export type BackgroundEnd =
  | { readonly kind: "foreground" }
  | { readonly kind: "awaiting" }
  | { readonly kind: "notified"; readonly at: RecordTime }

/**
 * 記録が起きた時刻。雑談のログが行ごとの時刻と日の区切りに、最終レポートがフェーズごとの所要時間に使う。
 *
 * - `stamped`: 起きた時刻が分かっている。`at` はそのイベントに打たれた時刻（`StampedEvent.at`。
 *   エポックミリ秒）
 * - `recovered`: 前のセッションの記録を組み直したもので、起きた時刻は transcript から戻せた。`at` はその時刻
 * - `restored`: 前のセッションの記録を組み直したもので、起きた時刻が分からない（transcript の行に時刻が無い・読めない）。
 *   流し直した時刻を代わりに入れると、昨日の一言が「いま」に見える
 */
export type RecordTime =
  | { readonly kind: "stamped"; readonly at: number }
  | { readonly kind: "recovered"; readonly at: number }
  | { readonly kind: "restored" }

/** 起点の依頼。その依頼の `request` の記録の `turnId` と時刻。 */
export type LaneOrigin = { readonly turnId: number; readonly at: RecordTime }

/** 前の依頼から持ち越したレーン。`title` は起点の依頼のメインの並列の群の要素の名前（無ければタスク ID）。 */
export type CarriedLane = {
  readonly lane: Lane
  readonly plan: PlannedWorkPlan
  readonly title: string
  readonly origin: LaneOrigin
}

/** ループが1件を終え、`/clear` で更新される前の会話。`favor` は、画面から消えるその会話のレポートのお願い（無ければ空）。 */
export type FinishedConversation = {
  readonly sessionId: SessionId
  readonly task: { readonly id: string; readonly name: string }
  readonly favor: string
}

export function recordTimeAt(time: RecordTime): number | undefined {
  return time.kind === "restored" ? undefined : time.at
}

/**
 * セッションの中で起きたことを起きた順に並べたもの。
 * ツールは `toolUseId` を持つ（あとから届く結果を突き合わせるため。表示には使わない）。
 * `speech` はメインビューには出さない（セリフは吹き出しだけに出す）が、過去のターンの吹き出しを引き直せるように記録には残す。
 */
export type SessionRecord =
  /**
   * 利用者の依頼。`images` は添えた画像のコピーと、格納先の原寸を指す id の組。
   * 原寸は記録に入らない（`hello` に載せない）。拡大して見るときは id で格納先から取りに行く（`promptImagePath`）。
   * `documents` は添えた文書の名前・種類・大きさで、中身は記録に入らない。
   *
   * `turnId` はそのターンの通し番号（`SessionState.nextTurnId`）。
   * 集計期間から古い記録が落ちても番号は振り直されないので、同じターンはセッションが続くかぎり同じ番号になる。
   */
  | {
      readonly kind: "request"
      readonly turnId: number
      readonly text: string
      readonly images: readonly RecordedPromptImage[]
      readonly documents: readonly RecordedPromptDocument[]
      readonly time: RecordTime
    }
  /**
   * バックグラウンドタスクが残っているあいだに送った言葉（脇の話）。`request` ではないのでターンの境目にならず、親のやり取りの中に登録される。
   * 答えは、後ろに続く `answersAside` の `speech` の記録。
   */
  | {
      readonly kind: "aside"
      readonly text: string
      readonly images: readonly RecordedPromptImage[]
      readonly documents: readonly RecordedPromptDocument[]
      readonly target?: ReplyTarget
      readonly time: RecordTime
    }
  | { readonly kind: "detail"; readonly markdown: string }
  /**
   * `report` ツールで受け取ったレポート。引数をそのまま持ち、1つの本文に組むのはメインビューの導出。
   * 本文（`detail`）とは別の種類にしてあるのは、このレポートがあるターンでは本文を出さないという判定に、どちらから来たかが要るため。
   * `toolUseId` は `image` の塊の画像を格納先から引く鍵（`reportImagePath`）。
   * `waitingLine` はメインビューには描かず、依頼を待つ間の吹き出しが読む（`shownReaction`）。
   */
  | {
      readonly kind: "report"
      readonly toolUseId: string
      readonly conclusion: string
      readonly keyFigures: KeyFigures
      readonly favor: string
      /** 残っていること。本文には描かず、入力欄の頭の次の一手の並びの元になる。 */
      readonly sessionRemaining: SessionRemaining
      readonly checks: readonly ReportCheck[]
      readonly task: ReportTask
      /** `report` が渡したフェーズの閉じ方。フェーズごとの所要時間で、後のフェーズを呼ばなかったフェーズを「未着手」と見分ける。 */
      readonly workPlanClosing: WorkPlanClosing
      readonly waitingLine: ReportWaitingLine
      /** やり取りの題。本文には描かない。 */
      readonly turnTitle?: string
      /** 変更のラベル。登録したときは `none` で、同じ `toolUseId` の `report-change-summary` が届いたら数に差し替わる。 */
      readonly changeSummary: ReportChangeSummary
      /** 検証のフェーズと件数。登録したときは `none` で、同じ `toolUseId` の `report-verification` が届いたらフェーズに差し替わる。 */
      readonly verification: ReportVerification
      /** レポートの時点の地図。登録したときは無く、同じ `toolUseId` の `report-map` が届いたら入る。 */
      readonly map?: ReportMap
      /** サーバが格納先に置いたときに測れた画像の寸法。続きから復元した記録では、格納先に置き直したときに埋まる。 */
      readonly imageSizes: readonly ReportImageSize[]
      /** サーバが格納先に置けなかった・寸法を測れなかった画像のパスと原因。描く側は最初から「出せない」の札にする。復元では置き直したときに埋まる。 */
      readonly unshelvedImages: readonly UnshelvedImage[]
      /** `a2ui` の版で受け付けた、書き手が書いたままの部品の一覧（旧い版では空）。 */
      readonly components: readonly A2uiWrittenComponent[]
      /** 受け付けた時刻。最後のフェーズの所要時間を閉じる端になる。 */
      readonly time: RecordTime
    }
  /**
   * `work_plan` ツールで受け取ったワークプランと、`finished` の `report` で tsukumo が閉じたワークプラン。
   * 届いた位置に登録するだけで、今のワークプランは `currentWorkPlan`、手順ごとのフェーズは `currentTurnSteps` が記録から導く。
   */
  | ({
      readonly kind: "work-plan"
      /** 登録した時刻。 */
      readonly time: RecordTime
    } & WorkPlan)
  /**
   * レーンのワークプラン。レーンの開始・返却・実行の写しで変わったときに、届いた位置に登録する。
   * 今のレーンのワークプランは `laneWorkPlanRecords` が記録から畳む。`work-plan` の記録の読み手は読まない。
   */
  | ({
      readonly kind: "lane-work-plan"
      readonly lane: Lane
      readonly time: RecordTime
    } & WorkPlan)
  /**
   * 前の依頼から持ち越したレーン。`request` の記録の直後に、決着していないレーンが1本以上あるときだけ1件登録する。
   * 今のレーンのワークプランの並びは `currentLaneWorkPlans` が記録から畳む。
   */
  | {
      readonly kind: "lanes-carried"
      readonly lanes: readonly CarriedLane[]
      readonly time: RecordTime
    }
  /**
   * 答え終わった質問（`question-answered`）。登録するのは答えが確定した1回だけで、あとから書き換えない。
   * 形は `MainViewEntry` の `question` と同じに揃える（メインビューはそのまま通す）。
   */
  | {
      readonly kind: "question"
      readonly toolUseId: string
      readonly questions: readonly Question[]
      readonly answers: readonly QuestionAnswer[]
      readonly briefs: readonly QuestionBrief[]
      readonly imageSizes: readonly ReportImageSize[]
      readonly unshelvedImages: readonly UnshelvedImage[]
    }
  | {
      readonly kind: "speech"
      readonly text: string
      readonly expression: Expression
      readonly time: RecordTime
      /** 補足メッセージへの答えか（届く前の `SessionState.asideTurn` を `answersAsideOf` で読んだ値）。 */
      readonly answersAside: boolean
    }
  /**
   * 吹き出しに出し始めた反応（`ShownReaction` と、受付の登録が完了したときの一言）の1行。`time` は出し始めた時刻。
   * 会話の流れの行（`conversationStreamRows`）だけが拾い、メインビューの本文・雑談のログ・会話のアーカイブは拾わない。
   */
  | {
      readonly kind: "reaction"
      readonly reaction: ReactionKind
      readonly text: string
      readonly expression: Expression
      readonly time: RecordTime
    }
  | {
      readonly kind: "tool"
      readonly toolUseId: string
      readonly name: string
      readonly input: unknown
      readonly nested: boolean
      /** 始まった時刻（{@link RecordTime}）。所要時間は帯の「依頼の手順」が導く。 */
      readonly startedAt: RecordTime
      readonly status: ToolRunStatus
      readonly backgroundEnd: BackgroundEnd
    }
  /**
   * 圧縮の区切り（`compact-boundary`）。中身を持たない（画面に出すのは細い線1本だけで、文言も数値も添えない）。
   * `trimToRecentTurns` の数え方（`request` の数）は変えない（他の記録と同じく、集計期間から外れれば一緒に落ちる）。
   */
  | { readonly kind: "compact-boundary" }
  /**
   * 会話の更新（`conversation-renewed`）。更新した会話の記録の先頭に1件だけ登録する。
   * `past` はこのループで終えた会話で、1件以上・古い順。次の更新はこの並びに1件足して作る。
   */
  | {
      readonly kind: "conversation-renewed"
      readonly past: readonly FinishedConversation[]
      readonly time: RecordTime
    }
  /**
   * 失敗で終わったターンの理由（`turn-finished` の `outcome` が `failed`）。そのターンの記録の末尾に1つだけ登録する。
   * メインビューがターンの末尾に「失敗で終わった」と理由を出すので、過去のターンを遡っても成功と見分けられる。
   * 雑談のログ・依頼の手順・吹き出しは拾わない。
   */
  | { readonly kind: "turn-failure"; readonly failure: TurnFailure }
  /**
   * 利用者が止めたターン（`turn-finished` の `outcome` が `interrupted`）の印。そのターンの記録の末尾に1つだけ登録する。
   * 中身を持たない（どこで止めたかは最後の `work-plan` の記録から導く）。
   * 雑談のログ・依頼の手順・吹き出しは拾わない。
   */
  | { readonly kind: "turn-interrupted" }
