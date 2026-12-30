// セッションドライバの契約。ここにあるのは型だけで、実際に何かを起こすコードは持たない。
// 実装は `createHibernatingDriver` ひとつで、中で起こす駆動は Agent SDK の `startSdkDriver` と、疑似セッションを流す `startFakeSession`（`fakeLauncher`）の2つ。
// SDK の語彙を名乗るもの（`query()` の options など）はここに書かず、駆動の adapter の `sdk-` で始まるファイルに置く。
//
// 既定のモデル・effort・許可モードは、ブラウザと同じ畳み先の `BUILTIN_SESSION_DEFAULT` が持つ。ここに置かない。

import type { ExpressionChoice } from "../../../shared/character-pack/expression-choice.ts"
import type { PromptDelayFootprint } from "../../../shared/diagnostic/diagnostic-record.ts"
import type { PresentSceneKind } from "../../../shared/diagnostic/present-scene.ts"
import type { SwallowedFailurePlace } from "../../../shared/diagnostic/swallowed-failure.ts"
import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"
import type { Answer, PendingAsk } from "../../../shared/session-driver/pending-ask.ts"
import type { PromptDocument } from "../../../shared/session-driver/prompt-document.ts"
import type { ReplyTarget } from "../../../shared/session/reply-target.ts"
import type {
  EffortLevel,
  ModelAlias,
  PermissionMode,
} from "../../../shared/session/run-setting-value.ts"
import type { FigurePreference, ReportBodyForm } from "../../../shared/session/session-default.ts"
import type { SessionDigest } from "../../../shared/session/session-digest.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionTurnList } from "../../../shared/session/session-turn-list.ts"
import type { ProgressNudgeSilence } from "../../../shared/session/speaking-pace.ts"
import type { ContextUsageReport } from "../../../shared/usage/context-usage.ts"
import type { PlanUsageReport } from "../../../shared/usage/plan-usage.ts"
import type { ChatSummary, PersonaMemory } from "../../core/chat-memory.ts"
import type { PresentSceneSource } from "./present-scene-keeper.ts"
import type { ShelvedPromptImage } from "./prompt-image-shelf.ts"
import type { ToolHookDurationLap } from "./tool-hook-clock.ts"

/** このセッションが仕事か雑談か。 */
export type SessionMode =
  /** 仕事。覚えたことを書き換える口とあらすじの印の口は渡らない。 */
  | {
      readonly kind: "work"
      /** `report` の `figure` の説明に効く、図を置くかの既定（起こすときの `SessionDefault`）。 */
      readonly figurePreference: FigurePreference
      /** `report` の合併・説明・記法の指示・検査を決める本文の組み方（起こすときの `SessionDefault`）。 */
      readonly reportBodyForm: ReportBodyForm
      /** いまの様子のうち、駆動の外にある材料を読む口。 */
      readonly presentSceneSource: PresentSceneSource
    }
  | {
      readonly kind: "chat"
      /** 渡ったときだけ `remember` と `forget` のツールが `mcpServers` に載る。 */
      readonly personaMemory: PersonaMemory
      readonly chatSummary: ChatSummary
    }

/** このセッションを新規に起こすか、続きから始めるか。続きから始める ID は、画面の切り替えで選ばれたもの。 */
export type SessionStart =
  /** 新規に起こす。 */
  | { readonly kind: "new" }
  /** 続きから始める（`sessionId` が続きのセッションのID）。 */
  | { readonly kind: "resume"; readonly sessionId: SessionId }

export type SessionDriverOptions = {
  /** セッションの作業ディレクトリ。 */
  readonly cwd: string
  /**
   * 作業ディレクトリを Claude Code が信頼しているか（利用者がそのフォルダの信頼の確認に答えたか。読むのは `isFolderTrusted`）。
   * 偽なら、プロジェクトの設定を読まずに起こし、そのことを `project-settings-skipped` で画面へ知らせる。
   */
  readonly folderTrusted: boolean
  /** `speak` の `expression` で受け付ける表情と、そのラベル（キャラクターパックから作る）。 */
  readonly expressions: readonly ExpressionChoice[]
  /**
   * このセッションを起こす許可モード（覚えた既定。共有の既定値）。
   * 起こしたあと帯から変えた値はここに戻らない（セッション限り）。
   */
  readonly permissionMode: PermissionMode
  /**
   * このセッションを起こすモデル（覚えた既定）。起こしたあと帯から変えた値はここに戻らない。
   * 休止から起こすときは SDK が報告した値（フルネームのことがある）が渡る。
   */
  readonly model: string
  /** このセッションを起こす effort（覚えた既定）。起こしたあと帯から変えた値はここに戻らない。 */
  readonly effort: EffortLevel
  /** `systemPrompt` に足す文字列（人格と tsukumo 側の規約と記憶。組み立ては `takeSystemPromptAppend`）。 */
  readonly systemPromptAppend: string
  readonly start: SessionStart
  /**
   * このセッションに付ける印（組み立ては `sessionTag`。キャラクターパックごと・雑談かどうかで違う）。
   * 次に起こしたときに、これでそのパックのセッションだけを見分ける。
   * ターンが終わるたびに付け直す（理由は `markSession`）。
   */
  readonly tag: string
  /** {@link SessionDriverOptions.tag} の印が付いたセッションのID を受け取る口。ここで例外を投げないこと。 */
  readonly onSessionMarked: (sessionId: SessionId) => void
  /** Claude の題を transcript に書けたときに、セッションのIDと書いた題を受け取る口。ここで例外を投げないこと。 */
  readonly onSessionTitled: (sessionId: SessionId, title: string) => void
  readonly mode: SessionMode
  /** 仕事の会話の `query()` から外す組み込みツールの名前（`Config.disallowedTools`）。 */
  readonly disallowedTools: readonly string[]
  /** 仕事の会話で、1 ターンのツール呼び出しがこの回数を超えたら `speak` で知らせさせる（`Config.turnStepLimit`）。 */
  readonly turnStepLimit: number
  /** 委譲中に吹き出しが黙り続けて進み具合の催促を差し込むまでの間（起こすときに読んだ `SpeakingPace.progressNudge`）。 */
  readonly progressNudgeSilence: ProgressNudgeSilence
  /**
   * 子プロセス（claude）へ引き継ぐ環境変数（`Config.inheritedEnv`）。駆動はこれに
   * Claude Code の催促を止める変数を足して渡す（`childProcessEnv`）。
   */
  readonly inheritedEnv: Readonly<Record<string, string | undefined>>
  /** Claude Code の設定ディレクトリ（`Config.claudeConfigDir`）。契約の記録を読む場所で、無ければ `~`。 */
  readonly claudeConfigDir?: string
  /** 取り込んだ tsukumo-plugins を `plugins` に載せるか（利用者が同じスキルとエージェントを入れていれば載せない）。 */
  readonly mountWorkflowPlugin: boolean
  /** 取り込んだ図のプラグイン（`plugins/tsukumo-figure`）を `plugins` に載せるか。`mountWorkflowPlugin` とは独立。 */
  readonly mountFigurePlugin: boolean
  /** ワークフローの `tw` のパス。hook の `lap-hook`・`ask-guard` を起こす。 */
  readonly workflowTw: string
  /** 利用者が登録した「読みにくい語」を読む口。`speak` の語彙の判定のたびに読み直し、計測の段階の照合に足す。 */
  readonly userPlainWords: () => readonly UserPlainWordSpelling[]
  /** 内部イベントを受け取る関数。投げても反復は止まらず、投げた失敗は `diagnose` へ渡る。 */
  readonly onEvent: (event: SessionEvent) => void
  /** 現在時刻（エポックミリ秒）を返す時計。 */
  readonly now: () => number
  /** 駆動が診断ログへ残したいことを受け取る関数。ここで例外を投げないこと。 */
  readonly diagnose: (diagnostic: DriverDiagnostic) => void
}

/** 駆動が `diagnose` へ渡す診断。行き先と書き出す形は配線が決める。 */
export type DriverDiagnostic =
  | PromptDelayFootprint
  | ToolHookDurationLap
  /** `report` の関所が `Stop` を止めた。時刻は配線が付ける。 */
  | { readonly flow: "report-gate-block" }
  /** いまの様子を依頼に添えた。時刻は配線が付ける。 */
  | { readonly flow: "present-scene"; readonly kinds: readonly PresentSceneKind[] }
  | {
      readonly flow: "swallowed-failure"
      readonly place: SessionFailurePlace
      readonly error: unknown
    }

export type SessionFailurePlace = Extract<SwallowedFailurePlace, { feature: "session" }>["place"]

/** `tw` の hook を走らせて失敗した場所。サブコマンド名と失敗の種類だけで、入出力は持たない。 */
export type WorkflowTwFailurePlace =
  | "ask-guard-failed"
  | "ask-guard-timed-out"
  | "ask-guard-not-started"
  | "ask-guard-unreadable"
  | "lap-hook-failed"
  | "lap-hook-timed-out"
  | "lap-hook-not-started"

/** 使用量の問い合わせを「取れない」に畳んだ場所。 */
export type UsageFailurePlace =
  | "context-usage-threw"
  | "context-usage-unreadable"
  | "plan-usage-threw"
  | "plan-usage-unreadable"

/**
 * 送った言葉をどう開くか。`request` は新しい依頼、`aside` は脇の話（親のやり取りに吊るす）。
 * `resent-request` は、会話の更新のあとに tsukumo が送り直す依頼（イベントは `resent` の付いた `request`）。
 */
export type PromptOpening = "request" | "aside" | "resent-request"

/** 利用者が送る言葉と添付。画像は格納先に置いたあと（id 付き）、文書は契約を通ったまま。 */
export type OutgoingPrompt = {
  readonly text: string
  readonly images: readonly ShelvedPromptImage[]
  readonly documents: readonly PromptDocument[]
  /** 入力欄に貼り付けた文。モデルへ送る文の包みにだけ使い、イベントには載せない。 */
  readonly pastes?: readonly string[]
}

export type SessionDriver = {
  /**
   * 利用者の言葉を1つ送る（ストリーミング入力への追加）。`opening` と同じ種類のイベント（`request` か `aside`）も同時に流れる。
   * 原寸の画像と文書の中身はモデルへ渡すだけで、イベントに載せる形へ落とすのは `promptOpeningEvent`。
   */
  readonly prompt: (prompt: OutgoingPrompt, opening: PromptOpening, target?: ReplyTarget) => void
  /**
   * 依頼を1つ送るが、記録に残さない。
   * 流れるのは `request` ではなく `turn-started` なので、送った文面は画面のログにも記録にも会話のアーカイブにも残らない。
   * 落とすのは組み立ての側ではなく、この時点。
   * 画像は添えられない（tsukumo が自分で足す一言のための口で、利用者の持ち物を運ばない）。
   */
  readonly promptWithoutRecord: (text: string) => void
  /** 実行中のターンを中断する。中断されたターンは `turn-finished` の `interrupted` で終わる（失敗にはしない）。 */
  readonly interrupt: () => Promise<void>
  /** 答え待ちに答える。解決済み・知らない id のときは `false`。 */
  readonly answer: (id: string, answer: Answer) => boolean
  /** いまの答え待ち（画面を組み直すときに使う）。 */
  readonly pending: () => readonly PendingAsk[]
  /** いまのコンテキストの内訳を取る。取れなかったときは「取れない」を返し、例外を投げない。 */
  readonly readContextUsage: () => Promise<ContextUsageReport>
  /**
   * いまのプラン使用量を、知らせを待たずに取りに行く（SDK の実験中の口）。
   * 取れなかった・claude.ai の契約でないときは例外を投げず、それぞれの結果を返す。
   */
  readonly readPlanUsage: () => Promise<PlanUsageReport>
  /**
   * 切り替え先の一覧のセッション1件の中身（依頼の数・要約・最後のセリフ）を transcript から読む。
   * ここは ID を絞らない。呼ぶ側が、読んでよい ID に絞ってから渡す。
   * 読めなかったときは「読めない」を返し、例外を投げない。
   */
  readonly readSessionDigest: (sessionId: SessionId) => Promise<SessionDigest>
  /**
   * セッション1件の依頼と結論の並びを transcript から読む。ID の絞り方と失敗の扱いは {@link readSessionDigest} と同じ。
   * 休止中は「読めない」を返す。
   */
  readonly readSessionTurns: (sessionId: SessionId) => Promise<SessionTurnList>
  /** モデルを切り替える。 */
  readonly setModel: (model: ModelAlias) => Promise<void>
  /**
   * effort を切り替える。受け付けられたら、その値を `effort-changed` で流す。
   */
  readonly setEffort: (effort: EffortLevel) => Promise<void>
  /** 許可モードを切り替える。 */
  readonly setPermissionMode: (mode: PermissionMode) => Promise<void>
  /** 利用者がこのセッションに題を付けたことを伝える。そのあとの Claude の題で上書きしなくなる。 */
  readonly noteUserTitle: () => void
  /** 会話が終わったか（`session-ended` を流したあと）。終わったあとの依頼は登録しても誰も読まない。 */
  readonly ended: () => boolean
  /**
   * 入力を閉じてセッションを終える。子プロセスも止まる。閉じる動作は呼んだその場で済ませる。
   * 返す約束は、子からの読み取りが終わると解け、拒否しない。
   */
  readonly close: () => Promise<void>
  /**
   * 子プロセスを終わらせ、次の `prompt`・`promptWithoutRecord` で同じセッションを `resume` で起こす（休止）。
   * `carry` は起こすときに渡し直す実行設定。SDK の駆動も疑似セッションの駆動も、同じ `createHibernatingDriver` が起こし直す。
   */
  readonly hibernate: (carry: HibernationCarry) => void
}

/** 休止から起こすときに渡し直す実行設定。休止に入る時点の `SessionState` の確定値で、無い欄は起きていたときの値のまま。 */
export type HibernationCarry = {
  readonly model?: string
  readonly effort?: EffortLevel
  readonly permissionMode?: PermissionMode
}

/** 休止の口を持たない駆動。休止のラッパーの中で起こし直される側。 */
export type AwakeDriver = Omit<SessionDriver, "hibernate">
