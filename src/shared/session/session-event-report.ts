// セッションの出来事（`SessionEvent`）のうち、`report` ツールの呼び出しに関するものの型。

import type { A2uiWrittenComponent } from "../report/a2ui-report-catalog.ts"
import type { ReportArgumentChars, ReportArgumentField } from "../report/report-argument-size.ts"
import type { KeyFigures } from "../report/report-block-comparison.ts"
import type { ReportChangeCount } from "../report/report-change-summary.ts"
import type { ReportCheck } from "../report/report-check.ts"
import type { ReportImageSize, UnshelvedImage } from "../report/report-image.ts"
import type { ReportMap } from "../report/report-map.ts"
import type { ReportTask } from "../report/report-task.ts"
import type { VerificationStage } from "../report/report-verification.ts"
import type { ToolErrorField } from "../report/tool-error-field.ts"
import type { SessionRemaining } from "./session-digest.ts"
import type { SpeechEvent } from "./session-event-speech.ts"
import type { ToolUseId } from "./tool-use-id.ts"
import type { WorkPlanClosing } from "./work-plan.ts"

/**
 * `report` の締めのセリフ（`report` ツールの `closing` 引数）。`none` は `closing` を持たなかった
 * ころの呼び出しで、transcript から組み直したときにだけ現れる。
 */
export type ReportClosing = SpeechEvent | { readonly kind: "none" }

/** `report` の待ちの一言（`report` ツールの `waitingLine` 引数）。`none` は Claude Code が書かなかった。 */
export type ReportWaitingLine = SpeechEvent | { readonly kind: "none" }

/** `report` ツールの呼び出しと、それに付く記録・差し戻し・変更の量のイベント。 */
export type ReportEvent =
  /**
   * メインが `report` ツールの引数を書き始めた（`includePartialMessages` の断片で、呼び出しの塊が開いた合図）。
   * 立ち絵の「書いている」の材料で、同じ `toolUseId` の `report` か `tool-finished` が届くまで続く。中身（引数の断片）は運ばない。
   */
  | { readonly kind: "report-drafting"; readonly toolUseId: ToolUseId }
  /**
   * 書いている途中の `report`（`a2ui` の版）の引数で、部品が 1 つ閉じた。部品 1 つにつき 1 イベント。
   * `component` は駆動が形を検査し終えたもの。同じ `toolUseId` の草稿が開いているときだけ畳み込みが登録する。
   */
  | {
      readonly kind: "report-draft-component"
      readonly toolUseId: string
      readonly component: A2uiWrittenComponent
    }
  /**
   * `report` ツールの呼び出し。メインが呼んだものだけが届く（サブエージェントの呼び出しは変換で捨てる）。
   * `checks`（検証結果）は無ければ空の配列、`favor` は無ければ空の文字列、`task` と `workPlanClosing`（フェーズの閉じ方）は無ければ `none`。
   * `keyFigures`（結論の直下に並べる数）は無ければ空の配列。
   * `toolUseId` は呼び出しの id で、差し戻しが同じ呼び出しの `tool-finished` と突き合わせるのに使う。
   * `closing`（締めのセリフ）は描いたあとに差し戻しが `speech` として出すもので、画面の状態はこの欄を読まない。
   * `waitingLine`（待ちの一言）は記録に写り、依頼を待つ間に `shownReaction` が出す。
   * `droppedCount` は部品の形に合わず境界で落とした部品と、式を評価できず静的な一覧から外した部品（`components` には書いたまま残る）の数で、画面の状態は読まない。
   * `sessionSummary` はセッション全体の要約で、書かれていなければ undefined。レポートには描かず、切り替え画面が transcript から読み戻す。
   * `sessionRemaining`（残っていること）も本文に描かず、入力欄の頭の次の一手の並びの元にする。切り替え画面と始め方の一覧の「前回の続き」は transcript から読み戻す。
   * `argumentChars` は渡した引数だけの字数で、使われ方の記録だけが読む。
   * `inheritedFields` は渡さずに、同じターンで直前に差し戻した呼び出しから値を引き継いだ欄の名前（`ReportInheritance` が埋める）。使われ方の記録だけが読む。
   * `conclusion` を渡さず引き継ぐ土台も無い呼び出しは、`conclusion` が空の文字列になる。
   * `conclusionSentenceChars` は `conclusion` の要素ごとの字数で、記法の検査だけが読む。
   * `conclusionFirstSentence` は `conclusion` の1要素目で、通った `report` の要約（`session-digest`）が読む。
   * `title`（セッション一覧の見出し）は書かれていなければ undefined。画面の状態は読まず、差し戻しのあとの出し直しで引き継ぐためだけに持つ（書き込むのは handler）。
   * `turnTitle`（やり取りの題）は書かれていないか空白だけなら undefined で、`MAX_TURN_TITLE_LENGTH` で切ってある。
   * `components` は `a2ui` の版で受け付けた部品の一覧で、部品を渡さない呼び出しでは空。本文の節・図・振り返りの部品は、この一覧の内容部品から導く。
   * `imageSizes` と `unshelvedImages` は `report` の引数ではなく、サーバが画像を格納先に置いたときに測った寸法と、格納先に置けなかった・寸法を測れなかったパスと原因。駆動は空で渡し、セッションの管理が畳む前に埋める。
   */
  | {
      readonly kind: "report"
      readonly toolUseId: ToolUseId
      readonly argumentChars: ReportArgumentChars
      readonly inheritedFields: readonly ReportArgumentField[]
      readonly conclusion: string
      readonly conclusionSentenceChars: readonly number[]
      readonly conclusionFirstSentence: string
      readonly keyFigures: KeyFigures
      readonly favor: string
      readonly checks: readonly ReportCheck[]
      readonly task: ReportTask
      readonly workPlanClosing: WorkPlanClosing
      readonly closing: ReportClosing
      readonly waitingLine: ReportWaitingLine
      readonly droppedCount: number
      readonly title?: string
      readonly turnTitle?: string
      readonly sessionSummary?: string
      readonly sessionRemaining: SessionRemaining
      /** 書き手が書いたままの部品の一覧（式・つまみ・`defs` を持つ）。初期値で評価した静的な一覧は `staticReportComponents` が作る。 */
      readonly components: readonly A2uiWrittenComponent[]
      readonly imageSizes: readonly ReportImageSize[]
      readonly unshelvedImages: readonly UnshelvedImage[]
    }
  /**
   * 引数が読めず（`conclusion` が文字列・文字列の配列・省略のどれでもない）`report` にならなかったメインの呼び出し。サーバの中だけで流れる。
   * `CallReview` が同じ `toolUseId` の `tool-finished` まで預かり、差し戻しの記録（`report-rejected`）にだけ使う（畳み込み・ブラウザには届かない）。
   */
  | {
      readonly kind: "report-malformed"
      readonly toolUseId: ToolUseId
      readonly argumentChars: ReportArgumentChars
    }
  /**
   * 結果が `isError` で返った `report` の呼び出しごとに、`CallReview` が `tool-finished` の直後に作る（記録の口で、画面の状態は読まない）。
   * `reasons` は差し戻しの種類の名前だけで、本文も文面も持たない。判定が差し戻したものはその理由、形の検査で落ちたもの（handler に届かなかったものと、組んだ値が落ちたもの）は `tool-error`。`a2ui` の版の部品の一覧が構造の規約に外れたものは `a2ui-structure` だけ。
   * `argumentChars` は呼び出しの生の引数の字数で、`inheritedFields` は引き継いだ欄の名前（どちらも受理した `report` と同じ）。
   * 引数が読めなかった呼び出しの `inheritedFields` は空。
   * `toolErrorFields` は形の検査で落ちた欄（zod の `issues` の欄名と `code`）で、結果の本文から取れたときだけ入る。構造の規約に外れたものは、違反の JSON Pointer を畳んだ欄名と違反の種類。
   */
  | {
      readonly kind: "report-rejected"
      readonly reasons: readonly string[]
      readonly argumentChars: ReportArgumentChars
      readonly inheritedFields: readonly ReportArgumentField[]
      readonly toolErrorFields: readonly ToolErrorField[]
      /** 理由に `plain-word` が入るときだけ、見つけた言い換え表（`PLAIN_WORDS`）の綴り。本文・文面は持たない。ほかは空。 */
      readonly plainWordSpellings: readonly string[]
    }
  /**
   * 通した `report` の呼び出しが、差し戻さず数えるだけの条に当てはまったとき、`CallReview` が描いた `report` の後ろに作る（記録の口で、画面の状態は読まない）。
   * `reasons` は当てはまった条の名前だけ。`argumentChars` と `inheritedFields` はその `report` と同じ。
   */
  | {
      readonly kind: "report-counted"
      readonly reasons: readonly string[]
      readonly argumentChars: ReportArgumentChars
      readonly inheritedFields: readonly ReportArgumentField[]
      /** 理由に `plain-word` が入るときだけ、見つけた言い換え表（`PLAIN_WORDS`）の綴り。本文・文面は持たない。ほかは空。 */
      readonly plainWordSpellings: readonly string[]
    }
  /**
   * `task` のある受理された `report` のあとに、依頼の頭の HEAD からの変更の量を tsukumo が git で数えて届ける。
   * `toolUseId` はその `report` の呼び出しの id。数えられなかったときは流れず、transcript からの復元でも流れない。
   */
  | ({
      readonly kind: "report-change-summary"
      readonly toolUseId: string
    } & ReportChangeCount)
  /**
   * `task` のある受理された `report` のあとに、作業ツリーの根の検証の記録の木が `report` の時点の作業ツリーの木と一致したとき、記録のフェーズと件数を届ける。
   * `toolUseId` はその `report` の呼び出しの id。記録が無い・読めない・形が違う・木が合わない・git が打てないときは流れず、transcript からの復元でも流れない。
   */
  | {
      readonly kind: "report-verification"
      readonly toolUseId: string
      readonly stages: readonly VerificationStage[]
    }
  /**
   * `task` のある受理された `report` のあとに、変えたファイルを地図の箱に当てたレポートの時点の地図を届ける。
   * `toolUseId` はその `report` の呼び出しの id。地図のファイルが無い・読めない・変更の量が数えられなかったときは流れず、transcript からの復元でも流れない。
   */
  | {
      readonly kind: "report-map"
      readonly toolUseId: string
      readonly map: ReportMap
    }
