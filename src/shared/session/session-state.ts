// セッションの状態。サーバとブラウザの両方が同じものを回す。
// 型とフィールドの doc コメントが契約の配置先。
//
// ここが持つのは「状態そのもの」だけで、イベント1件でどう変わるか（`advanceSessionState`）や、姿から導くだけのもの（`/` 補完の候補など）は置かない。

import type { CharacterInfo, CharacterPackEntry } from "../character-pack/character.ts"
import type { Expression } from "../character-pack/expression.ts"
import type { DiaryWriting } from "../diary/diary.ts"
import type { ItemInfo, ItemSeatMap } from "../item/item.ts"
import type { WrittenReactionsState } from "../recommendation/reaction.ts"
import type { RecommendationCard } from "../recommendation/recommendation-card.ts"
import type { WelcomeGreetingState } from "../recommendation/welcome-greeting.ts"
import type { TaskSummaryResult } from "../repository/task-summary.ts"
import type { ApiTrouble } from "../session-driver/api-trouble.ts"
import type { BackgroundTask } from "../session-driver/background-task.ts"
import type { StampedPendingAsk } from "../session-driver/pending-ask.ts"
import type { StampedPermissionDenial } from "../session-driver/permission-denial.ts"
import type { RateLimit } from "../session-driver/rate-limit.ts"
import type { PreviousUsageReview, UsageProposalRun, UsageReview } from "../usage/usage-review.ts"
import { INITIAL_ASIDE_TURN, type AsideTurnState } from "./aside-turn.ts"
import { BUILTIN_BACKGROUND_MODELS, type BackgroundModels } from "./background-model.ts"
import type { ChatConsolidationHalt } from "./chat-consolidation-halt.ts"
import type { CommandDescription } from "./command-description.ts"
import type { GearPreferences } from "./gear-preference.ts"
import type { EffortLevel } from "./run-setting-value.ts"
import type { SessionChoice } from "./session-choice.ts"
import { BUILTIN_SESSION_DEFAULT, type SessionDefault } from "./session-default.ts"
import type { ModelEffortSupport } from "./session-event-setting.ts"
import type { SessionInfo } from "./session-info.ts"
import type { SessionRecord } from "./session-record.ts"
import { NO_SETTING_MARK, type SettingMarks } from "./setting-mark.ts"
import { INITIAL_SPEAKING_PACE_STATE, type SpeakingPaceState } from "./speaking-pace.ts"
import {
  CLOSED_SDK_TURN,
  INITIAL_SPEECH_EXPRESSION,
  type SdkTurn,
  type TurnProgress,
} from "./turn-progress.ts"
import type { Speech } from "./turn-speech.ts"
import type { SessionWorkflowFields } from "./workflow-state.ts"

/**
 * セッションの今の姿。イベントを1件ずつ畳んで作るので、ここに無い情報は画面にも出ない。
 *
 * `partialUtterance` は書きかけの本文で、完成した本文（`utterance`）が来たら空に戻る（断片と完成メッセージの両方が届いても二重に登録されない）。
 */
export type SessionState = {
  /**
   * 吹き出しに並べて出す、今のターンのセリフ（古い→新しいの順。件数の上限は無く、ターンの境目だけで区切る）。
   * `request` の時点で空にする（前のターンの一言を消し、次のターンに移ったことが画面から分かるようにする）。
   * そのターンでまだ `speak` が呼ばれていなければ空配列。
   */
  readonly speeches: readonly Speech[]
  /** 直近のセリフ（`speak`）に添えられた表情。反応（`shownReaction`）の表情はここに書かない。 */
  readonly speechExpression: Expression
  /**
   * 今のターンで `speak` が呼ばれたか（前のターンのセリフを捨てて今のターンだけの並びにするか、今のターンに続けて登録するかの判定に使う）。
   * `request`・記録を持たないターンの始まり・脇の話・`/clear`（`conversation-cleared`）で false に戻る。
   * 続きのターン（`turn-resumed`）とターンの終わりでは戻さず持ち越すので、SDK のターン（{@link sdkTurn}）の持ち物にはしない。
   */
  readonly speechCalledInTurn: boolean
  /**
   * SDK のターンの持ち物（{@link SdkTurn}）。依頼・記録を持たないターンの始まり・脇の話・続きのターンで開き、`turn-finished` / `session-ended` で閉じる。
   * 開いているのは `turn` が `running` のときだけ（`idle`・`finished` なのに開いた組も、`running` なのに閉じた組も起きない）。
   * 型の上では作れるので、開く・閉じるのは `turn` を動かす同じ関数に限る。
   */
  readonly sdkTurn: SdkTurn
  /**
   * 補足メッセージを受けたターンの決まり（{@link AsideTurnState}。遷移は `nextAsideTurn`）。
   * `turn` と別に持つのは、`report` の関所と差し戻しが `turn` を持たずに同じ遷移を回すため。
   */
  readonly asideTurn: AsideTurnState
  /** 確定した記録。書きかけの本文は含まない。 */
  readonly records: readonly SessionRecord[]
  /**
   * 書きかけの本文。完成した本文が来たら空に戻る。
   * ターンの境目ごとに記録へ流す格納先で、`utterance` は SDK のターンが閉じていてもここを通って記録に登録され、メインビューも `turn` を見ずに読むので、{@link sdkTurn} の持ち物にはしない。
   */
  readonly partialUtterance: string
  /** 答え待ちの列（許可プロンプトと質問）。届いた時刻つき。 */
  readonly pending: readonly StampedPendingAsk[]
  /** 自動判定に拒否され、利用者の答えを待っている呼び出し。届いた順・届いた時刻つき。 */
  readonly permissionDenials: readonly StampedPermissionDenial[]
  /** `init` がまだ届いていないか、届いてセッションID・許可モードが分かっているか。 */
  readonly session: SessionInfo
  /**
   * いま動いているモデル。`session` の外に置く（{@link SessionInfo} を参照）。
   * まだどちらの口からも届いていなければ undefined（`init` 前に何を出すかは読む側が見た目上の既定へ畳む）。
   */
  readonly model?: string
  /**
   * 会話の作業ディレクトリ（最後に届いた `init` の `cwd`）。
   * transcript に `init` は残らないので、続きから復元した直後は次の依頼の `init` が届くまで無い。
   */
  readonly cwd?: string
  /**
   * モデルごとの effort の対応（{@link ModelEffortSupport}）。帯の effort のドロップダウンが、いまのモデルで選べる段を絞るのに読む。
   * 源は `model-effort-support` だけ。まだ届いていなければ空で、読む側は「対応するかどうか分からない」に畳む。
   */
  readonly modelEffortSupport: readonly ModelEffortSupport[]
  /**
   * いま効いている effort（最後に届いた `effort-changed`）。
   *
   * まだ届いていなければ undefined（見た目上の既定へは畳まない）。
   */
  readonly effort?: EffortLevel
  /** モデル・effort・許可モードの設定の点の元（{@link SettingMarks}）。 */
  readonly settingMarks: SettingMarks
  /**
   * 入力欄の `/` 補完に出せるコマンド名（`init` のたびに上書きされる）。端末専用（`terminal_slash_commands`）は除いてある。
   * `init` はセッション開始直後には来ず、最初の依頼を送るまで届かない（実測）ので、それまでは空配列のまま。
   */
  readonly slashCommands: readonly string[]
  /** SDK の `init` で届いたスキルの名前（`init` のたびに上書きされる）。`init` が届く前は空配列。 */
  readonly skillNames: readonly string[]
  /** SDK の `init` で届いたサブエージェントの名前（`init` のたびに上書きされる）。`init` が届く前は空配列。 */
  readonly agentNames: readonly string[]
  /**
   * SDK から届いたコマンドの説明（名前と説明の組）。端末専用のものも混ざったままの生の一覧。
   * `supportedCommands()` はセッション開始後すぐに届く（実測。`init` を待たない）。説明がまだ届いていなければ空配列。
   */
  readonly commandDescriptions: readonly CommandDescription[]
  /** セッションが終わった理由。動いている間は undefined。 */
  readonly endedReason?: string
  /**
   * いまの代が、作業ディレクトリを Claude Code が信頼していないためにプロジェクトの設定を読まずに起きたか。入力欄の上の帯が知らせる。
   * 源は `project-settings-skipped` だけ。起こし直すと初期値の false へ戻り、新しい代が信頼を確かめ直して流し直す。
   */
  readonly projectSettingsSkipped: boolean
  readonly driverDormant: boolean
  /** ターンの進み具合（{@link TurnProgress}）。始まった時刻・終わった時刻もここが持つ。 */
  readonly turn: TurnProgress
  /**
   * ターンが終わった回数（`turn-finished` / `session-ended` が実際にターンを終わらせたときだけ増える）。
   * `turn` が `running` に移っても戻さない。
   * 使用量の行などはこれを取り直しの合図にする。時刻にすると、凍らせたサーバの時計の下でターンごとに同じ値になる。
   */
  readonly finishedTurnCount: number
  /**
   * 次に始まるターンに振る通し番号。ターンが始まるたびに1つ増え、記録が集計期間から落ちても
   * 戻らないので、同じターンはセッションが続くかぎり同じ番号になる。
   *
   * 番号を位置（何番目のターンか）で決めると、集計期間（`MAX_SESSION_STATE_TURNS`）がいっぱいになったあといちばん新しいターンの番号が止まる。
   * 描く側はその番号を React の `key` に使っているので、止まると別のターンが同じ部品として使い回され、書き上げる演出（マウント時にしか走らない）が二度と起動しなくなる（実測）。
   */
  readonly nextTurnId: number
  /**
   * 集計期間（`MAX_SESSION_STATE_TURNS`）から外して記録に無い、依頼で始まるターンの数。`/clear`（`conversation-cleared`）で 0 に戻る。
   * `nextTurnId` からは導けない（あちらは記録を持たないターンの始まりでも進み、`/clear` で戻らない）。
   */
  readonly droppedTurnCount: number
  /** 会話の最初の依頼の文。まだ依頼が無ければ無く、集計期間から外れても残る。 */
  readonly firstRequestText?: string
  /**
   * タスク一覧。`tasks-changed` が届くまでは `{ kind: "loading" }`（{@link TaskSummaryResult}）。
   */
  readonly tasks: TaskSummaryResult
  /**
   * 始め方の一覧のおすすめのカードに添える理由（前回の続きと、おすすめの順のタスク `MAX_RECOMMENDATION_CARDS` 件まで）。
   * 源は `recommendation-changed` だけで、届くたびに丸ごと置き換える。空は「まだ無い」で、画面はカードを理由なしで出す。
   * `tasks` と同じく起こし直しをまたいで残す。
   */
  readonly recommendation: readonly RecommendationCard[]
  /**
   * 迎えの挨拶（反応の行は持たない）。源は `welcome-greeting-changed` だけ。
   * `/clear` と起こし直しのどちらでも、いったん初期の `none` へ戻してから新しい代の挨拶が書き直される。
   */
  readonly welcomeGreeting: WelcomeGreetingState
  /**
   * 反応の行。源は `reactions-written` だけ。
   * `/clear` では戻さない（書き直さない）。起こし直すと初期の `none` へ戻り、新しい代が書き直す。
   */
  readonly writtenReactions: WrittenReactionsState
  /**
   * キャラビューが立ち絵を取りに行く先（`character-changed` が届くまでは undefined）。
   * 素材そのものは持たない（`portraits` の値は `/character/<pack>/<file>` の URL）。
   */
  readonly character?: CharacterInfo
  /**
   * キャラクターパックの一覧。使用中以外のパックも姿ごと持つ。
   * `character-changed` と一緒に届く。まだ届いていないときは空。
   */
  readonly characterPacks: readonly CharacterPackEntry[]
  /**
   * アイテムの一覧（全キャラクター共通。足した順）。源は `items-changed` だけで、届くたびに丸ごと置き換える。
   * 起こすたびに流し直される。まだ届いていないときは空。
   */
  readonly items: readonly ItemInfo[]
  /**
   * パックの名前 → そのパックの席ごとのアイテム。源は `items` と同じ `items-changed`。
   * 行の無いパックは全席が空。
   */
  readonly itemSeats: Readonly<Record<string, ItemSeatMap>>
  /**
   * 切り替え先として選べるセッションの一覧。
   * `sessions-changed` と一緒に届く。起こしたときの姿に、利用者のピン・題の操作と、新規のセッションが載ったこと、Claude が付けた題を書けたことだけを重ねる（ターンのたびには引き直さない）。
   * まだ届いていない・印の付いたセッションが1つも無いときは空。
   */
  readonly sessions: readonly SessionChoice[]
  /**
   * 直近でツールが失敗した時刻（`tool-finished` の `isError` が true のときの `at`）。まだ一度も失敗していなければ undefined。
   * 立ち絵の「失敗でびくっ」の判定にだけ使う。
   * 次のターンが始まっても戻さない（期間が過ぎれば判定の側で自然に「今は失敗直後ではない」に戻る）。
   */
  readonly lastToolFailureAt?: number
  /**
   * 雑談モードに入っているか。入っている間はレポートを出さず、メインビューが立ち絵と会話のログになる。
   * 源は `chat-mode-changed` だけ。切り替えは駆動の起こし直しなので、起こし直したあとにサーバから流れ直す（起こし直しで状態が初期値へ戻るため）。
   */
  readonly chatMode: boolean
  /**
   * 雑談のサイドバーの「最近の話題」に出す見出し（新しい順）。要約の本文ではなく、写しから取り出した見出しだけ。
   * 源は `chat-topics-changed` だけ。雑談で起こしたときだけサーバから流れ直す（仕事のときは空のまま）。
   */
  readonly chatTopics: readonly string[]
  /**
   * 定着が続けて失敗して止まっているか。止まっていれば「最近の話題」に1行出す。
   * 源は `chat-consolidation-halted` だけ。サーバが起こし直しをまたいで引き継ぐ。
   */
  readonly chatConsolidationHalt: ChatConsolidationHalt
  /**
   * 雑談のサイドバーの「覚えていること」に出す一覧（`persona.md` の `## 覚えたこと`）。`- ` を外した文面で、古い→新しいの順。
   * 源は `remembered-lines-changed` だけ。起こし直すと初期値の空へ戻る。
   */
  readonly rememberedLines: readonly string[]
  /**
   * 新しいセッションを起こすときの既定（設定の歯車が読み書きする）。
   * いま動いているセッションの値ではない（帯から変えてもここは変わらない）。
   * 源は `session-default-changed` だけ（届くまでは同梱の既定）。
   */
  readonly sessionDefault: SessionDefault
  /** 裏方の問い合わせ4つのモデル。源は `background-models-changed` だけ（届くまでは同梱の既定）。 */
  readonly backgroundModels: BackgroundModels
  /** 話しかける間合い。源は `speaking-pace-changed` だけ。 */
  readonly speakingPace: SpeakingPaceState
  readonly gearPreferences?: GearPreferences
  /**
   * 契約プラン。トークン消費の画面の題の右の札に出す。源は `plan` だけ。
   * まだ届いていない・取れなかったのどちらも同じ undefined（画面は区別しないので、型でも分けない）。
   */
  readonly plan?: string
  /**
   * いまバックグラウンドで動いているタスク。ターンの進み具合（{@link turn}）とは独立で、ターンが終わっても動いている間はここに残る。
   * 源は `background-tasks-changed` だけで、届くたびに丸ごと置き換える。
   * `session-ended` で空にする（claude のプロセスが終わればバックグラウンドタスクも一緒に終わる。SDK は起動時に何も流さないので、起こし直しで初期値の空へ戻るのもそのまま正しい）。
   */
  readonly backgroundTasks: readonly BackgroundTask[]
  /**
   * {@link backgroundTasks} が最後に空になった時刻。待ちの一言の間は、ターンが閉じた時刻とこれの遅いほうから数える。
   * 一度も空になっていなければ無い。
   */
  readonly backgroundTasksEmptiedAt?: number
  /**
   * このセッションをあとで起こす予約（`CronCreate`・`ScheduleWakeup`・`/loop`）の数。
   * `scheduled-wakeups-changed` が届くたびに置き換え、メインのターンの `CronCreate`・`ScheduleWakeup` の呼び出しごとに仮に 1 足す（`Stop` が来ずに終わるターンがあるため。次に届いた件数が置き換える）。
   * `session-ended` で 0 にする。組み直した出来事では動かさない（前のプロセスのセッション限りの予約は、プロセスと一緒に消えている）。
   */
  readonly scheduledWakeups: number
  /**
   * 見直しの状態。源は見直しのイベント（`UsageReviewEvent`）だけ。
   * 見直しは会話とは別の使い捨ての問い合わせで走るので、会話の `turn-finished` / `session-ended` では動かさず、起こし直しでも残す。
   * 前回の結果を出すのはこの状態ではない。
   */
  readonly usageReview: UsageReview
  /**
   * 前回の見直しの結果。{@link usageReview} とは別の状態で、起こし直しでもプロセスの再起動でも消えない
   * （源は `usage-review-result` が届くたびと、プロセスを起こしたとき1回だけホームのファイルを読む口）。
   * `usage-proposal-dismissed` が届くと、見送った提案をここからも取り除く（「前回の提案」を開き直したときに、見送ったはずの札が出ないようにするため）。
   */
  readonly previousUsageReview: PreviousUsageReview
  /**
   * 結果の提案の実行（「<名前>に頼む」「タスクにする」）の状態。源は見直しのイベントだけで、{@link usageReview} と同じく会話のターンでは動かさない。
   */
  readonly usageProposalRun: UsageProposalRun
  /**
   * 成果の日記書きの進み。帯の「いまの作業」の「振り返り中」が読む。
   *
   * 源は `diary-requested` / `diary-drafting` / `diary-stage` / `diary-written` / `diary-failed` の5つ。
   * 振り返りは会話とは別の使い捨ての問い合わせで会話のターンと並んで進むので、会話の `turn-finished` / `session-ended` では動かさない。
   * `written` と `failed` は次の `diary-requested` まで持ち続ける。起こし直すと初期値の `idle` から始まる。
   */
  readonly diaryWriting: DiaryWriting
  /**
   * いまのターンで API が不調か（{@link ApiTrouble}。入力欄の経過時間の行に「再試行中」を出す
   * 材料と、失敗で終わったときの理由の材料）。源は `api-retry` / `api-error` で、ターンの
   * 境目と、モデルが何かを出したとき（`MODEL_OUTPUT_EVENT_KINDS`）に `none` へ戻る。
   */
  readonly apiTrouble: ApiTrouble
  /**
   * 利用上限の状態（{@link RateLimit}。入力欄の経過時間の行が出す）。源は `rate-limit-changed`
   * だけで、ターンの境目では戻さない（セッションを通した状態で、次の知らせが来るまで持つ）。
   */
  readonly rateLimit: RateLimit
} & SessionWorkflowFields

export const INITIAL_SESSION_STATE: SessionState = {
  speeches: [],
  speechExpression: INITIAL_SPEECH_EXPRESSION,
  speechCalledInTurn: false,
  sdkTurn: CLOSED_SDK_TURN,
  asideTurn: INITIAL_ASIDE_TURN,
  records: [],
  partialUtterance: "",
  pending: [],
  permissionDenials: [],
  session: { kind: "starting" },
  model: undefined,
  modelEffortSupport: [],
  effort: undefined,
  settingMarks: {
    model: NO_SETTING_MARK,
    effort: NO_SETTING_MARK,
    permissionMode: NO_SETTING_MARK,
  },
  slashCommands: [],
  skillNames: [],
  agentNames: [],
  commandDescriptions: [],
  endedReason: undefined,
  projectSettingsSkipped: false,
  driverDormant: false,
  turn: { kind: "idle" },
  finishedTurnCount: 0,
  nextTurnId: 0,
  droppedTurnCount: 0,
  firstRequestText: undefined,
  tasks: { kind: "loading" },
  recommendation: [],
  welcomeGreeting: { kind: "none" },
  writtenReactions: { kind: "none" },
  character: undefined,
  characterPacks: [],
  items: [],
  itemSeats: {},
  sessions: [],
  lastToolFailureAt: undefined,
  chatMode: false,
  chatTopics: [],
  chatConsolidationHalt: { halted: false },
  rememberedLines: [],
  sessionDefault: BUILTIN_SESSION_DEFAULT,
  backgroundModels: BUILTIN_BACKGROUND_MODELS,
  speakingPace: INITIAL_SPEAKING_PACE_STATE,
  plan: undefined,
  backgroundTasks: [],
  scheduledWakeups: 0,
  workflowSteps: [],
  workflowProgress: [],
  workflowRuns: [],
  laneSeats: [],
  usageReview: { kind: "idle" },
  previousUsageReview: { kind: "none" },
  usageProposalRun: { kind: "idle" },
  diaryWriting: { kind: "idle" },
  apiTrouble: { kind: "none" },
  rateLimit: { kind: "clear" },
}
