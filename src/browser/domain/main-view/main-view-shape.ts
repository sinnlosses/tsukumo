// メインビューに出す記録・ステップ・やり取りの形。
// 形だけを持ち、記録から導く判断は持たない。

import type { A2uiReportComponent } from "../../../shared/report/a2ui-report-catalog.ts"
import type { ReportChangeSummary } from "../../../shared/report/report-change-summary.ts"
import type { ReportImageSize, UnshelvedImage } from "../../../shared/report/report-image.ts"
import type { WrittenReportView } from "../../../shared/report/report-static-component-list.ts"
import type { ReportTask } from "../../../shared/report/report-task.ts"
import type { RecordedPromptDocument } from "../../../shared/session-driver/prompt-document.ts"
import type { RecordedPromptImage } from "../../../shared/session-driver/prompt-image.ts"
import type { QuestionBrief } from "../../../shared/session-driver/question-brief.ts"
import type { Question, QuestionAnswer } from "../../../shared/session-driver/question.ts"
import type { TurnFailure } from "../../../shared/session-driver/turn-failure.ts"
import type { LaneTaskId } from "../../../shared/session/lane.ts"
import type { ReplyTarget } from "../../../shared/session/reply-target.ts"
import type { SessionRemaining } from "../../../shared/session/session-digest.ts"
import type { FinishedConversation, ToolRunStatus } from "../../../shared/session/session-record.ts"
import type { PhaseShift } from "../../../shared/session/work-plan-shift.ts"
import type { MeasuredTime } from "../../../shared/utils/elapsed-time.ts"
import type { ReportImageSource } from "../report/report-image-source.ts"
import type { LeafValue } from "../report/report-leaf-value.ts"
import type { MainViewDraftPending } from "./main-view-draft-pending.ts"
import type { MainViewSurfaceHead, MainViewSurfaceLeafRegion } from "./main-view-surface-shape.ts"

/**
 * メインビューに時系列で流す1件分の記録。
 * 描く側が読むだけの形で、ここが決めた結果を渡す（`mainViewEntries`）。
 */
export type MainViewEntry =
  | {
      readonly kind: "request"
      /** そのターンの通し番号（`SessionState.nextTurnId` が振ったもの）。 */
      readonly turnId: number
      readonly text: string
      readonly images: readonly RecordedPromptImage[]
      readonly documents: readonly RecordedPromptDocument[]
      readonly at?: number
    }
  /**
   * キャラクターからの質問（AskUserQuestion）と、それに対する答え。`answers[i]` は
   * `questions[i]` に対する答え（{@link QuestionAnswer}。選んだか任せたか。選ばなかった質問は `labels` が空）。
   * `toolUseId` は preview と添え書きの図の画像の格納先を引く鍵。
   * `briefs` は答え待ちのときの添え書き（無ければ空）で、`imageSizes`・`unshelvedImages` はその図の寸法と置けなかったパス。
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
      readonly kind: "tool"
      readonly name: string
      readonly input: unknown
      readonly status: ToolRunStatus
    }
  | {
      readonly kind: "detail"
      readonly markdown: string
      readonly origin: Extract<
        MainViewStepOrigin,
        { readonly kind: "detail" | "partial-utterance" }
      >
    }
  /**
   * `report` ツールで受け取ったレポート。引数はここで欄に組んである（`reportRegionsOf`）。
   * `detail` と分けてあるのは、このレポートがあるやり取りでは本文（`detail`）を出さないため（`selectToolReports`）。
   * `task` は本文に組まず、描く側がタスク見出し行と見出しに出す。
   * `conclusion` は組む前の結論で、畳んだときの先頭行に使う（`groupIntoSteps`）。
   * `changeSummary` は記録の変更のラベルをそのまま通したもの。
   * `toolUseId` は `report` ツールの呼び出しの ID。
   */
  | {
      readonly kind: "report"
      readonly toolUseId: string
      readonly regions: MainViewReportRegions
      readonly conclusion: string
      readonly task: ReportTask
      readonly sessionRemaining: SessionRemaining
      readonly turnTitle?: string
      readonly changeSummary: ReportChangeSummary
    }
  /**
   * `work_plan` の呼び出しでフェーズが移ったこと（`phaseShiftOf`）。
   * 出すものが1つも無い記録からは作らない。
   * 終えたフェーズのまとめは中間レポートになる（`groupIntoSteps`）。
   */
  | {
      readonly kind: "phase-shift"
      readonly position: RecordPosition
      readonly finished: Extract<PhaseShift["finished"], { readonly kind: "finished" }>
      /** 終えたフェーズの所要。記録の時刻から測れなければ `unknown`。 */
      readonly duration: MeasuredTime
      /** レーンの `lane-work-plan` の記録から作ったときだけ持つ。 */
      readonly lane?: MainViewLaneMark
    }
  /**
   * 失敗で終わったターンの理由（`SessionRecord` の `turn-failure` をそのまま通す）。
   * ステップには入れない（やり取りの末尾に1つだけ出す印なので、`groupIntoTurns` がステップから外して `MainViewTurn.failure` に移す）。
   */
  | { readonly kind: "turn-failure"; readonly failure: TurnFailure }
  /** 利用者が止めたターンの印（`SessionRecord` の `turn-interrupted`）。`turn-failure` と同じく、ステップには入れない。 */
  | { readonly kind: "turn-interrupted" }
  /**
   * 脇の話と、それへの答えのセリフ（`answersAside` の `speech`）。
   * `groupIntoSteps` が対にして、届いた時点で最後のステップの `MainViewStep.asides` に移す。
   */
  | { readonly kind: "aside"; readonly text: string; readonly target?: ReplyTarget }
  | { readonly kind: "aside-answer"; readonly text: string }

/**
 * `report` ツールの本文の欄の並び。描くのは `a2ui` の値で、`sections` は中身のある節の `id` と見出しの字だけを持つ。
 * `a2ui` は `a2ui` の版の部品の一覧を A2UI の面で描くための値（{@link MainViewA2uiReport}）。
 */
export type MainViewReportRegions = {
  readonly kind: "regions"
  readonly sections: readonly MainViewReportSection[]
  readonly a2ui: MainViewA2uiReport
}

/**
 * 部品の一覧で描く本文の値。`none` は根の `Report` が無い記録で、節は無く、頭とお願いだけを持つ（描くのは頭とお願いだけ）。
 * `sections` は根の子の部品の ID から、その子が写った節の欄の ID と見出しの行（`## …`。見出しの無いセクションは空文字）。整形で塊の残らない子は持たない。
 * `markdownLeaves` は `Markdown` の内容部品の ID から、その内容部品の Markdown（欄外注と畳みを包んだもの。整形で落ちた内容部品は空文字）。
 * 書き手の生 HTML を通す内容部品だけが文字列で描かれ、ほかの内容部品は持たない。
 * `leafValues` は内容部品の ID から、その内容部品の図表番号・寄せられた欄外注（{@link LeafValue}）。
 * 節の内容部品に加えて `Report.figure` の内容部品と振り返りの内容部品も持ち、整形で落ちた内容部品は持たない。
 * `figure` と `retrospective` は、部品の木に節の入れ物が無い図と振り返りの欄（{@link MainViewSurfaceLeafRegion}）。欄が無ければ `none`。
 * `imageSource` は画像の内容部品が `src` を作る取り出し元（格納先に置いていない本文は `none`）。
 * `favor` はお願いの本文（無ければ空文字）と、合図の行の印が飛ぶ先の `id`。
 */
export type MainViewA2uiReport =
  | {
      readonly kind: "none"
      readonly head: MainViewSurfaceHead
      readonly favor: { readonly id: string; readonly text: string }
    }
  | {
      readonly kind: "surface"
      readonly components: readonly A2uiReportComponent[]
      readonly written: WrittenReportView
      readonly sections: Readonly<
        Record<string, { readonly regionId: number; readonly heading: string }>
      >
      readonly markdownLeaves: Readonly<Record<string, string>>
      readonly leafValues: Readonly<Record<string, LeafValue>>
      readonly figure: MainViewSurfaceLeafRegion
      readonly retrospective: MainViewSurfaceLeafRegion
      readonly imageSource: ReportImageSource
      readonly head: MainViewSurfaceHead
      readonly favor: { readonly id: string; readonly text: string }
    }

/**
 * 節の欄。`id` は整形して図を先頭に足したあとの節の並びの位置。
 * `heading` は節の `heading` の字そのもの（前後の空白を除く。見出しの無いセクションは空文字）。
 */
export type MainViewReportSection = {
  readonly id: number
  readonly heading: string
}

/** メインビューの本文。`report` ツールの本文は欄の並びで、ほかの本文（`detail`・フェーズのまとめ）は Markdown 1本の欄。 */
export type MainViewReportBody =
  | MainViewReportRegions
  | { readonly kind: "markdown"; readonly markdown: string }

export type MainViewToolRun = Extract<MainViewEntry, { readonly kind: "tool" }>
export type MainViewQuestion = Extract<MainViewEntry, { readonly kind: "question" }>

/** ステップの中で起きたこと。ツールの実行か、キャラクターからの質問。 */
export type MainViewAction = MainViewToolRun | MainViewQuestion

/**
 * やり取りが失敗で終わったか（`MainViewTurn.failure`）。`failed` のときだけ、描く側がやり取りの末尾に「失敗で終わった」と理由を出す。
 * 1つのやり取りに失敗が2つ以上あれば（バックグラウンドタスクのあとの続きのターンも失敗したときなど）、いちばん新しいものを出す。
 */
export type MainViewTurnFailure =
  | { readonly kind: "none" }
  | { readonly kind: "failed"; readonly failure: TurnFailure }
  | { readonly kind: "interrupted" }

/**
 * 1ステップ＝レポート1件と、それに続く出来事。
 *
 * `body` は画面に出す本文（{@link MainViewStepBody}）。
 *
 * `mark` は、その本文の扱い（{@link MainViewStepMark}）。
 *
 * `interim-kept` / `interim-folded` は中間レポート（`report` ツールの最後でない呼び出し〔`selectToolReports`〕か、フェーズのまとめ〔`groupIntoSteps`〕）。
 * 自分より後ろに本文を持つステップがあれば（`markSupersededSteps`）`interim-folded`、無ければ `interim-kept`。
 * 描く側はどちらも畳める `<details>` にする。
 * `body` が `none` のステップは常に `plain`。
 *
 * `final` は、その本文が最終レポート（そのやり取りで最後の、中間でない本文）（`markFinalReport`）。
 * 箱を外してラベルを載せる印（`.main-step.is-final`）で、書き上げる演出を掛ける相手を選ぶのにも使う。
 * ラベルを出すかどうかはこれだけでは決まらない（`MainViewTurn.hasInterimReport` と本文の `task` と組み合わせる）。
 * いちばん新しいやり取りでは、やり取りが閉じているときだけ付く（`mainViewTurns` の `closed` 引数）。
 *
 * `id` は、そのやり取りの中で作られた順に先頭から数えた通し番号。
 * `limitTurnEntries` が上限を超えた分を古いほうから落としても、残ったステップの `id` は変わらない（`groupIntoSteps` で、落とす前に振る）。
 * 描く側はこれをステップの `key` に使う。
 * 添字を `key` にすると、古いステップが落ちて添字がずれた瞬間に、別のステップへ `<details>` の `open` が乗り移って見える。
 */
export type MainViewStep = {
  readonly id: number
  readonly body: MainViewStepBody
  readonly origin: MainViewStepOrigin
  readonly mark: MainViewStepMark
  readonly actions: readonly MainViewAction[]
  /** このステップの後ろに足す脇の話（古い順）。 */
  readonly asides: readonly MainViewAside[]
}

export type MainViewStepMark = "plain" | "interim-kept" | "interim-folded" | "final"

export function isInterimStep(step: Pick<MainViewStep, "mark">): boolean {
  return step.mark === "interim-kept" || step.mark === "interim-folded"
}

/** やり取りの中の記録の位置。依頼を除いて先頭から数える（`Turn` の `records` の添字）。 */
export type RecordPosition = number

/**
 * ステップの本文がどこから来たか。
 * `report` ツールから来たステップはその呼び出しの ID を、記録の本文とフェーズのまとめは源の記録の位置（{@link RecordPosition}）を持ち、会話の流れの行とはその値で対応する。
 * 記録の参照では対応させない（姿の全体を受け取り直すと記録の参照が替わり、前の結果を引き継いだステップと食い違う）。
 * `partial-utterance` は記録になる前の書きかけの本文、`none` は本文を持たないステップ。
 */
export type MainViewStepOrigin =
  | { readonly kind: "tool-report"; readonly toolUseId: string }
  | { readonly kind: "detail"; readonly position: RecordPosition }
  | { readonly kind: "phase-summary"; readonly position: RecordPosition }
  | { readonly kind: "partial-utterance" }
  | { readonly kind: "none" }

/** フェーズの見出しの字（「2/4 フェーズの名前」）。無ければ `none`。 */
export type MainViewPhaseLabel =
  | { readonly kind: "none" }
  | {
      readonly kind: "phase"
      readonly label: string
      readonly duration: MeasuredTime
      readonly skipped: boolean
      readonly lane?: MainViewLaneMark
    }

/** 中間レポートを出したレーンの印。 */
export type MainViewLaneMark = {
  readonly taskId: LaneTaskId
  readonly edge: "solid" | "dotted"
}

/**
 * ステップの本文。本文が無い（レポートより前に起きたことをまとめたステップか、出さないと決めた本文）なら `none`。
 * `firstLine` は畳んだときの `<summary>` に出す1行で、フェーズのまとめなら終えたフェーズの見出し、`report` なら結論（空なら作業の名前）、どちらも無ければ本文の先頭行（`extractFirstLine`）。
 * `task` はタスク見出し行と見出しに出すタスクで、`report` ツールの外の本文では常に `none`。
 * `finishedPhase` はタスク見出し行に添える終えたフェーズの見出しで、フェーズのまとめだけが持つ。
 * `report` は最終レポートの印が立つと、頭を最終のときの頭に替える（`markFinalReport`）。
 * `changeSummary` は最終レポートの変更のラベル（「変えたファイル」の題の数）。`task` のある最終レポートだけが数を持ち、ほかは `none`（`markFinalReport`）。
 */
export type MainViewStepBody =
  | { readonly kind: "none" }
  | {
      readonly kind: "text"
      readonly report: MainViewReportBody
      readonly firstLine: string
      readonly task: ReportTask
      readonly finishedPhase: MainViewPhaseLabel
      readonly changeSummary: ReportChangeSummary
      readonly sessionRemaining?: SessionRemaining
      readonly turnTitle?: string
    }

export const NO_BODY = { kind: "none" } as const satisfies MainViewStepBody

export type MainViewAside = {
  readonly text: string
  /** 部品や表の行を指して聞いたときだけ持つ。 */
  readonly target?: ReplyTarget
  readonly answer:
    | { readonly kind: "waiting" }
    | { readonly kind: "answered"; readonly text: string }
}

/** やり取りの頭に出す依頼。文面と、添えた画像のコピーと文書の札で1つ。添えていなければ `images`・`documents` は空。 */
export type MainViewRequest = {
  readonly text: string
  readonly images: readonly RecordedPromptImage[]
  readonly documents: readonly RecordedPromptDocument[]
  /** 依頼を送った時刻（エポックのミリ秒）。記録に時刻が無いときは付かない。 */
  readonly at?: number
}

/**
 * 利用者の依頼1件と、それ以降のステップ。
 * `request` が undefined なのは、最初の依頼より前の記録（セッションの途中から追い始めたときに起こる）。
 * `id` は追加されても番号がずれないように先頭から数えた通し番号で、タブの選択を保つのに使う。
 */
export type MainViewTurn = {
  readonly id: number
  readonly request?: MainViewRequest
  readonly steps: readonly MainViewStep[]
  /**
   * このやり取りに中間レポートが1つ以上あるか（`markFinalReport`）。
   * 最終レポートのラベルを出す条件の1つ（もう1つは本文の `task`）。本文が1つしか無く `task` も無いやり取りでは「最終」が何も区別しないので出さない。
   */
  readonly hasInterimReport: boolean
  /** 上限を超えて落とした画面に出す記録の件数。0 のときは何も落としていない。 */
  readonly droppedCount: number
  /** このやり取りが失敗で終わったか（{@link MainViewTurnFailure}）。 */
  readonly failure: MainViewTurnFailure
  /**
   * まだステップとして画面に出ていない `report` の草稿（{@link MainViewDraft}。届いた順）。
   * 目次の材料（`steps`）には入らない。いちばん新しいやり取りにだけ載る。
   */
  readonly drafts: readonly MainViewDraft[]
  /**
   * 会話の更新（`conversation-renewed`）の直後の依頼で始まったやり取りだけが持つ、このループで終えた会話（古い順）。それ以外は空。
   * 記録は依頼より前に登録されるので、やり取りに載せる口はここだけ（`pre-request` のやり取りは作らない）。
   */
  readonly renewed: readonly FinishedConversation[]
}

/**
 * `a2ui` の版の `report` の草稿1つ。書いている途中の引数か、届いたが確定するまで伏せている記録の部品から作る。
 * `blank` は根の `Report` がまだ届いていない書き始めで、紙の骨組みだけを描く。
 * `parts` の `components` は根から辿れる部品だけ。`regions` はそれを描く欄（図・合図の行・所要時間は持たない）。
 * `task` は根の `task`（見出しの行に出す）。`pending` はまだ届いていない部品（{@link MainViewDraftPending}）。
 * `writing` は引数をいま書いている途中か。差し戻されて書き直しを待つ草稿と、届いたが確定を待つ草稿は偽。
 */
export type MainViewDraft =
  | { readonly kind: "blank"; readonly toolUseId: string }
  | {
      readonly kind: "parts"
      readonly toolUseId: string
      readonly writing: boolean
      readonly components: readonly A2uiReportComponent[]
      readonly regions: MainViewReportRegions
      readonly task: ReportTask
      readonly pending: MainViewDraftPending
    }

/** やり取りの脇の話を、届いた順に1本にしたもの。 */
export function turnAsides(turn: MainViewTurn): readonly MainViewAside[] {
  return turn.steps.flatMap((step) => step.asides)
}
