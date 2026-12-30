// セッションを持つ係 `createSessionManager` の入口（`SessionManagerOptions`）と出口（`SessionManager`）の型。

import type { ServerFrame } from "../../../shared/frame.ts"
import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"
import type { SessionDigest } from "../../../shared/session/session-digest.ts"
import type { RestoredEvent, SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionTurnList } from "../../../shared/session/session-turn-list.ts"
import type { ContextUsageReport } from "../../../shared/usage/context-usage.ts"
import type { PlanUsageReport } from "../../../shared/usage/plan-usage.ts"
import type { PreviousUsageReview } from "../../../shared/usage/usage-review.ts"
import type { ChatArchive } from "../../chat/core/archive/chat-archive-port.ts"
import type { ChatConsolidationSource } from "../../chat/core/consolidation/chat-consolidation-writer.ts"
import type { DiagnosticLog } from "../../diagnostic/core/diagnostic.ts"
import type { ReportArchiveWriter } from "../../report/core/archive/report-archive-port.ts"
import type {
  ReadReportImage,
  ReportImageShelf,
} from "../../report/core/image/report-image-shelf.ts"
import type { ReportUsageLog } from "../../report/core/usage/report-usage.ts"
import type { ChangeCountGit } from "../../repository/core/change-count-git.ts"
import type { CheckRecordSource } from "../../repository/core/check-record-source.ts"
import type { PromptImageShelf } from "../../session-driver/core/prompt-image-shelf.ts"
import type { SessionDriver } from "../../session-driver/core/session-driver.ts"
import type { ContextUsageLog } from "../../usage/core/context-usage.ts"
import type {
  ExperienceMetricLog,
  SplitRelease,
} from "../../usage/core/experience/experience-metric.ts"
import type { TokenUsageLog } from "../../usage/core/token-usage.ts"
import type { CommandSession, SessionLaunchRequest } from "./command-session-port.ts"
import type { ReportMapReader } from "./event/report-map.ts"
import type { HibernationStanding } from "./hibernation-hold.ts"

/**
 * 代がイベント1件を受けた結果。
 *
 * - `dropped`: 閉じた代のものなので捨てた
 * - `received`: いまの代が受け取った
 * - `renewed`: 受け取った。会話の更新で tsukumo が送った `/clear` の `conversation-cleared` だった
 */
export type EventReception = "dropped" | "received" | "renewed"

export type SessionManagerOptions = {
  /** 作ったその場で起こす最初の代の指定。 */
  readonly firstLaunch: SessionLaunchRequest
  /** 現在時刻（エポックミリ秒）を返す関数（呼び出し側が時計を渡す。テストは偽の時計を渡す）。 */
  readonly now: () => number
  /** イベントをまとめる間隔（ミリ秒）。既定は `EVENT_BATCH_INTERVAL_MS`。 */
  readonly batchIntervalMs: number
  /** 会話のアーカイブの書き込みの関数（雑談と仕事の両方が書く）。 */
  readonly chatArchive: ChatArchive
  /**
   * 仕事の行に付ける `project`（アーカイブの `docs/architecture/chat-mode.md`「会話のアーカイブ」）。
   * リポジトリの名前だけで、パスは持たない。セッションを作るときに1回だけ配線層が取って渡す。
   */
  readonly project: string
  /**
   * 定着の出どころ（`ChatConsolidationSource`）。疑似セッションでは `dont-consolidate`。
   * いつ起こすか（駆動由来のターンの終わり。雑談・仕事とも）と、セッションの中で1本に絞るのはここ。
   */
  readonly chatConsolidation: ChatConsolidationSource
  /**
   * トークン消費の書き込みの関数。
   * 前の `result` からの増分を出すのは `TokenUsageRecorder`（駆動1代ぶんの持ち物として前回の累計を覚えている）で、渡した先は「どこに・どんな形で書くか」しか持たない。
   */
  readonly tokenUsageLog: TokenUsageLog
  /**
   * コンテキストの内訳の書き込みの関数。
   * セッション1つにつき1行で、いつ書くか（＝そのセッションでまだ書いていない最初のターンの終わり）を決めるのは `createContextUsageRecorder` が返す係。
   * 渡した先は「どこに・どんな形で書くか」しか持たない。
   */
  readonly contextUsageLog: ContextUsageLog
  /** 進行の計測値の書き込みの関数。何を1行にするかは `createExperienceMetricRecorder` が返す係が決める。 */
  readonly experienceMetricLog: ExperienceMetricLog
  /** 診断ログの書き込みの関数。畳んだイベントの種類・時刻・駆動の代だけを1件ずつ渡す。 */
  readonly diagnosticLog: DiagnosticLog
  /** 描いた `report` 1回につき1行、塊の使われ方を書く口。 */
  readonly reportUsageLog: ReportUsageLog
  /** 利用者が登録した「読みにくい語」を読む口。呼ぶたびに読み直し、記録の計測の段階の照合に足す。 */
  readonly userPlainWords: () => readonly UserPlainWordSpelling[]
  /**
   * 依頼に添えた画像の原寸の格納先。`/prompt-image/<id>` で配る側と同じ格納先を渡すこと。
   * 置くのと捨てるのはここで、`prompt` を受けたときに置き、記録から依頼が消えたときに捨てる。
   */
  readonly promptImageShelf: PromptImageShelf
  /**
   * `image` の部品と質問の preview の画像の格納先。`/report-image/` で配る側と同じ格納先を渡すこと。
   * 駆動から届いた `report` と新しく登録された質問を受けたときに置き（続きから復元した再生では、記録の集計期間に残った時刻が分かり24時間以内の `report` の画像を、更新時刻がその時刻以前のものだけ読み直して置く）、記録にも答え待ちにも無くなったときに捨てる。
   */
  readonly reportImageShelf: ReportImageShelf
  /** タスクの最終レポートの保存先へ書く口。いつ・何を書くかは `createReportArchiver` が返す係が決める。 */
  readonly reportArchive: ReportArchiveWriter
  /** `image` の塊と質問の preview の画像のパスを読む口（cwd から解く）。 */
  readonly readReportImage: ReadReportImage
  /**
   * セッションを1つ起こす（起こし直しも含む）一続き。
   * 駆動を起こすだけでなく、パックを決めて続きを探し、復元した履歴を流すところまでを1つでやる（`createSessionLaunch` が実体）。
   * ここは駆動の種類（SDK か fake driver か）を知らない。
   *
   * 受け口は2つ。`onEvent` は駆動（と見張り）から新しく届くイベントで、受けた結果（{@link EventReception}）を返す。
   * `onRestoredEvents` は前のセッションの記録を組み直した再生だけを、まとめて1回で受ける。
   *
   * 知らない名前のときに何を起こすかも、名前を覚えるかどうかも呼び出し側が決める。
   */
  readonly launchSession: (
    onEvent: (event: SessionEvent) => EventReception,
    onRestoredEvents: (events: readonly RestoredEvent[]) => void,
    request: SessionLaunchRequest,
  ) => Promise<SessionDriver>
  /** 止めない場合のどれにも当たらない状態がこの ms 続いたら、代の駆動を休止する。無ければ休止しない（`Config.hibernateAfterMs`）。 */
  readonly hibernateAfterMs?: number
  /**
   * ホームに残っている前回の見直しの結果。
   * 起こしたときに1回だけ読み、初期の姿（`SessionState.previousUsageReview`）に載せる。
   */
  readonly readPreviousUsageReview: () => PreviousUsageReview
  /**
   * 作業ディレクトリのタスク一覧の見張りを起こす。起こし直しをまたいで1つだけ動き、閉じるまで続く。
   * 流すイベントは、そのときの代の駆動のイベントと同じ扱いで畳む。
   */
  readonly watchTasks: (onEvent: (event: SessionEvent) => void) => SessionWatcher
  /** 最終レポートの変更のラベルを数える、作業ディレクトリの git の口。 */
  readonly changeCountGit: ChangeCountGit
  /** 最終レポートの検証のフェーズと件数を運ぶ、作業ディレクトリの記録と git の口。 */
  readonly checkRecordSource: CheckRecordSource
  /** 最終レポートの変えたファイルを、作業ディレクトリの地図の箱に当てる口。 */
  readonly readReportMap: ReportMapReader
}

/** 閉じるまで生きている見張り。 */
type SessionWatcher = {
  readonly close: () => void
  /** 画面が1つでも購読しているあいだだけ真にする（動かすのは見張りが要るあいだだけ）。 */
  readonly setWatching: (watching: boolean) => void
  /** 次の見回りを待たず今すぐ1回読み、読み終えてから解決する。 */
  readonly refresh: () => Promise<void>
}

/**
 * セッション1つぶんの持ち物。起こした時点で駆動も起こし始める。
 * `create` のフェーズは無い（これが持つセッションは1つで、切り替えは中で起こし直す。複数のセッションは `SessionRegistry` が並べる）。
 */
export type SessionManager = {
  /** コマンドの受け手に見せる口。代は呼ばれたその時点のものを返す。 */
  readonly commandSession: CommandSession
  /**
   * いまのコンテキストの内訳を駆動から取る。
   * 押すのではなく引くので、状態にもフレームにも乗らない。取れなかったときは「取れない」。
   */
  readonly readContextUsage: () => Promise<ContextUsageReport>
  /**
   * いまのプラン使用量を駆動から取る。
   * 押すのではなく引くので、状態にもフレームにも乗らない。取れなかったときは「取れない」。
   */
  readonly readPlanUsage: () => Promise<PlanUsageReport>
  /** タスク一覧を今すぐ1回読み直し、読み終えてから解決する。 */
  readonly refreshTasks: () => Promise<void>
  /** 仕切りを離した1回を体験の記録へ書く。セッションIDがまだ無いときは書かない。 */
  readonly recordSplit: (release: SplitRelease) => void
  /**
   * セッション1件の中身を駆動から取る。
   * 読んでよいのは、いま配っている一覧（`sessions-changed`）に載ったものと、いま出しているセッションだけ。
   * 画面から届いたIDでよその transcript を読まない。
   * それ以外と、取れなかったときは「読めない」。
   */
  readonly readSessionDigest: (sessionId: SessionId) => Promise<SessionDigest>
  /** 依頼と結論の並びを駆動から取る。読んでよいIDは {@link readSessionDigest} と同じ。 */
  readonly readSessionTurns: (sessionId: SessionId) => Promise<SessionTurnList>
  /** 接続を購読に加える。まず `hello` を1つ送ってから加え、外すための関数を返す。 */
  readonly subscribe: (send: (frame: ServerFrame) => void) => () => void
  /**
   * 状態が変わるたびに `listener` を同期で呼ぶ。外すための関数を返す。
   * 画面の購読には数えない（タスク一覧の見張りも、最初のタブを待つ場面も始めない）。
   */
  readonly watchState: (listener: () => void) => () => void
  readonly hibernationStanding: () => HibernationStanding
  /** 呼ばれた時点で休止できなければ何もしない。 */
  readonly hibernate: () => void
  /**
   * 駆動を閉じる（claude の子プロセスを残さないため、使い終わったら必ず呼ぶ）。閉じる動作は呼んだその場で済ませる。
   * 返す約束は、起こし直しで閉じた前の駆動も含めた閉じ終わりで、拒否しない。
   */
  readonly close: () => Promise<void>
}
