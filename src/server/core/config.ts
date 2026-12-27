// 環境変数の解釈と、環境変数の名前の表。
// 値の意味と既定は各名前の doc コメントが正典で、利用者向けの一覧は `docs/readme/configuration.md`「環境変数」。
// セッションの印（`sessionTag` / `readSessionMark`）は環境変数ではないので、ここには置かない。

import { nonBlankString } from "../../shared/utils/non-blank-string.ts"
import {
  resolveViewPort,
  resolveViewPortFallbackBase,
  type ViewPortResolution,
} from "./view-port.ts"

/**
 * tsukumo が読む環境変数の名前の全部。`audience` が `user` の名前は `docs/readme/configuration.md` に載せる。
 * `test` はテスト・撮影・試し用の口。
 */
export const ENV_NAMES = {
  /**
   * ビューを配るポート（既定は `DEFAULT_VIEW_PORT`）。
   * 既定のまま塞がっていれば +1 ずつ20個まで試し、明示したときはずらさない（`resolveViewPort`）。
   * 開発用のインスタンスの既定は空きポート（{@link readDevelopmentConfig}）。
   */
  viewPort: { name: "TSUKUMO_VIEW_PORT", audience: "user" },
  /**
   * `TSUKUMO_VIEW_PORT` が未設定のときに使う既定ポートの起点を差し替える（既定は `DEFAULT_VIEW_PORT`）。
   * 読めない値は無視して既定を使い、`TSUKUMO_VIEW_PORT` と違って起動を止めない。
   * `TSUKUMO_VIEW_PORT` を明示したときは効かない。
   *
   * 実際の既定ポート帯（`DEFAULT_VIEW_PORT`〜+19）はほかの tsukumo が普段使っているので、そこを丸ごと塞いで「全部塞がっている」経路を確かめるテストはそこを使えない。
   * この口で起点をテストごとの私的な帯へ逃がす。
   */
  viewPortFallbackBase: { name: "TSUKUMO_VIEW_PORT_FALLBACK_BASE", audience: "test" },
  /**
   * キャラクターパック定義ディレクトリのパス（相対は cwd 相対、絶対はそのまま。既定は同梱の `tsukumo-spirit`）。
   * パスとしてだけ解き、パックの名前では指せない（`local` は `<cwd>/local`）。
   * 一覧は同梱・ホーム・起動先の `characters/local` を常に返すので、要るのはその外に置いたときだけ。
   */
  character: { name: "TSUKUMO_CHARACTER", audience: "user" },
  /** 起動時にタブを自動で開くか（`0` のときだけ開かない）。 */
  openView: { name: "TSUKUMO_OPEN_VIEW", audience: "user" },
  /** セッションドライバ（`sdk` / `fake`。既定は `sdk`）。 */
  driver: { name: "TSUKUMO_DRIVER", audience: "user" },
  /** ビューとファイルを開くホスト（`cmux` / `browser` / `none`。未設定・知らない値は cmux の中なら `cmux`、外なら `browser`）。 */
  host: { name: "TSUKUMO_HOST", audience: "user" },
  /** fake driver で、起こした直後に流す場面の名前（疑似セッションの `turns[].name`）。 */
  fakeScene: { name: "TSUKUMO_FAKE_SCENE", audience: "test" },
  /** fake driver で、名指しした場面の手を先頭から何個まで流すか（正の整数）。 */
  fakeSceneUntil: { name: "TSUKUMO_FAKE_SCENE_UNTIL", audience: "test" },
  /**
   * fake driver が読む疑似セッションの索引のファイルのパス（相対は cwd 相対。既定は同梱の `fixture/fake-session/index.json`）。
   * 読ませるのは架空の会話だけで、利用者と Claude の実物の会話（transcript・SDK のイベント）を渡さない。
   */
  fakeSession: { name: "TSUKUMO_FAKE_SESSION", audience: "test" },
  /**
   * ワークフローの設定の読み書きと hook（`lap-hook`・`ask-guard`）で呼ぶ `tw` のパス（既定は取り込みの `bin/tw`。取り込みを載せないときは PATH の `tw`）。
   * 疑似セッションの撮影や自動テストで、取り込みを書き換えずに偽の `tw` へ差し替える口。
   */
  tw: { name: "TSUKUMO_TW", audience: "test" },
  /**
   * サーバの時計を凍らせる瞬間（ISO 8601 の瞬間。末尾に `Z` かオフセットが要る）。
   * E2E が走らせるたびに同じ成果物を得るための口で、進まない時計になる。
   */
  fixedClock: { name: "TSUKUMO_FIXED_CLOCK", audience: "test" },
  /**
   * tsukumo が自分の持ち物を置くホームのパス（相対は cwd 相対、絶対はそのまま。`~` は展開しない）。
   * 既定は `~/.tsukumo` で、開発用のインスタンスだけはその下の `dev/<チェックアウトの名前>`（`devHomePlaces`）。
   * 読むのは {@link readConfig} ではなく `tsukumoHomeDir`（配線層から配る道が無い）。
   */
  home: { name: "TSUKUMO_HOME", audience: "user" },
  /**
   * 仕事の会話の `query()` の `disallowedTools` に渡すツール名（カンマ区切り。既定は `DEFAULT_DISALLOWED_TOOLS`）。
   * 渡した名前は組み込みツールの定義ごと文脈から消える。`none` を渡すと何も外さない。
   */
  disallowedTools: { name: "TSUKUMO_DISALLOWED_TOOLS", audience: "user" },
  /**
   * 仕事の会話で 1 ターンのツール呼び出しがこの回数（正の整数。既定は `DEFAULT_TURN_STEP_LIMIT`）を超えたら、`speak` で知らせさせる。
   * 読めない値は既定に倒す。
   */
  turnStepLimit: { name: "TSUKUMO_TURN_STEP_LIMIT", audience: "user" },
  /**
   * 止めない場合のどれにも当たらない状態がこの分（0 以上の整数。既定は `DEFAULT_HIBERNATE_AFTER_MINUTES`）続いた部屋を休止する。
   * `0` で休止しない（予算による休止も働かない）。読めない値は既定に倒す。
   */
  hibernateAfterMinutes: { name: "TSUKUMO_HIBERNATE_AFTER_MINUTES", audience: "user" },
  /**
   * 休止までの ms（正の整数）。あれば `hibernateAfterMinutes` より先に効く。試験で休止を数秒で起こすための口。
   * 固定の時計のあいだは効かない（休止しない）。
   */
  hibernateAfterMs: { name: "TSUKUMO_HIBERNATE_AFTER_MS", audience: "test" },
} as const satisfies Record<string, { name: string; audience: "user" | "test" }>

/**
 * 直近 30 日の使用量の集計（`summarize_usage.py --days 30`）で 1 度も呼ばれていなかった組み込みツール。
 * 呼ばれるようになったら、この一覧から外す。
 */
const DEFAULT_DISALLOWED_TOOLS: readonly string[] = [
  "NotebookEdit",
  "Artifact",
  "ArtifactComments",
  "ArtifactData",
]

const DEFAULT_TURN_STEP_LIMIT = 200

const DEFAULT_HIBERNATE_AFTER_MINUTES = 30

/** cmux のターミナルが付ける環境変数（cmux の変数で、tsukumo 用ではない）。値はワークスペースの ID で、空でなければ cmux の中。 */
const CMUX_WORKSPACE_ID_ENV_NAME = "CMUX_WORKSPACE_ID"
/**
 * Claude Code の設定ディレクトリ（Claude Code の変数で、tsukumo 用ではない）。
 * 未設定・空は `~`。相対は cwd 相対、`~` は展開しない（`TSUKUMO_HOME` と同じ）。
 */
const CLAUDE_CONFIG_DIR_ENV_NAME = "CLAUDE_CONFIG_DIR"

/**
 * セッションドライバの種類。
 * `fake` は本物の claude を起こさず、疑似セッションどおりにイベントを流す（`readFakeSession`）。
 */
export type ConfigDriver =
  | { readonly kind: "sdk" }
  | {
      readonly kind: "fake"
      /** 疑似セッションのファイルのパス。未設定・空なら undefined ＝ 同梱のファイル。 */
      readonly sessionPath?: string
      /** 名指しする場面を、セッションを起こす順に並べたもの。空なら依頼を受けるまで `opening` だけ。 */
      readonly scenes: readonly string[]
      /** 名指しした場面の手を流す個数の上限。未設定・正の整数でない値なら undefined ＝ 全部流す。 */
      readonly sceneUntil?: number
    }

/**
 * ビューとファイルを開くホストの種類。
 * `cmux` は cmux の埋め込みブラウザのタブとファイルのプレビューのタブで開く。
 * `browser` は macOS の既定のブラウザ・アプリで開く。
 * `none` は何も開かない（URL は起動時に出るので手で開く）。
 */
export type HostKind = "cmux" | "browser" | "none"

/**
 * キャラクターパックの指し方。
 * `bundled` は同梱の既定、`directory` は `TSUKUMO_CHARACTER` で指したディレクトリのパス（空でない・trim 済み。相対は cwd 相対）。
 */
export type CharacterSource =
  | { readonly kind: "bundled" }
  | { readonly kind: "directory"; readonly path: string }

export type Config = {
  /** `TSUKUMO_VIEW_PORT` と `TSUKUMO_VIEW_PORT_FALLBACK_BASE` を畳んだポートの決定。`invalid` のとき止めるのは呼び出し側。 */
  readonly viewPort: ViewPortResolution
  readonly character: CharacterSource
  readonly openView: boolean
  readonly driver: ConfigDriver
  readonly host: HostKind
  /** `CMUX_WORKSPACE_ID` の値（未設定・空白だけなら undefined）。cmux のホストがタブの一覧を絞るのに使う。 */
  readonly cmuxWorkspaceId?: string
  /** `TSUKUMO_TW` の値（未設定・空なら undefined ＝ 既定の `tw`）。 */
  readonly twCommand?: string
  /** `CLAUDE_CONFIG_DIR` の値（未設定・空なら undefined ＝ `~`）。 */
  readonly claudeConfigDir?: string
  /** 凍らせる瞬間。未設定・読めない値なら undefined ＝ 本物の時計。 */
  readonly fixedClock?: Temporal.Instant
  readonly disallowedTools: readonly string[]
  readonly turnStepLimit: number
  /** 休止までの ms。無ければ休止しない（固定の時計がある・`TSUKUMO_HIBERNATE_AFTER_MINUTES` が `0`）。 */
  readonly hibernateAfterMs?: number
  /**
   * 起こした環境変数の全部。claude の子プロセスへそのまま引き継ぐためのもので、tsukumo 自身はここから読まない。
   * SDK の `env` は tsukumo 自身の環境と混ぜずに丸ごと置き換えるので、足したい変数（`childProcessEnv` が足すもの）と一緒に渡す必要がある。
   */
  readonly inheritedEnv: Readonly<Record<string, string | undefined>>
}

/**
 * 環境変数を1回だけ読んで設定にする。不正な値でここでは落とさない。
 * 読めない値は既定へ倒し、ポート番号のように起動を止めるべきものだけを呼び出し側が判断する。
 */
export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const driver: ConfigDriver =
    env[ENV_NAMES.driver.name]?.trim() === "fake"
      ? {
          kind: "fake",
          sessionPath: nonBlankString(env[ENV_NAMES.fakeSession.name])?.trim(),
          scenes: commaSeparated(env[ENV_NAMES.fakeScene.name] ?? ""),
          sceneUntil: parsePositiveInteger(env[ENV_NAMES.fakeSceneUntil.name]),
        }
      : { kind: "sdk" }
  const fixedClock = parseInstant(env[ENV_NAMES.fixedClock.name])
  const hibernateAfterMs = readHibernateAfterMs(env, fixedClock)
  return {
    viewPort: resolveViewPort(
      env[ENV_NAMES.viewPort.name],
      resolveViewPortFallbackBase(env[ENV_NAMES.viewPortFallbackBase.name]),
    ),
    character: readCharacterSource(env[ENV_NAMES.character.name]),
    openView: env[ENV_NAMES.openView.name]?.trim() !== "0",
    driver,
    host: readHost(env),
    cmuxWorkspaceId: nonBlankString(env[CMUX_WORKSPACE_ID_ENV_NAME])?.trim(),
    twCommand: nonBlankString(env[ENV_NAMES.tw.name])?.trim(),
    claudeConfigDir: nonBlankString(env[CLAUDE_CONFIG_DIR_ENV_NAME])?.trim(),
    fixedClock,
    disallowedTools: parseToolNames(env[ENV_NAMES.disallowedTools.name]),
    turnStepLimit:
      parsePositiveInteger(env[ENV_NAMES.turnStepLimit.name]) ?? DEFAULT_TURN_STEP_LIMIT,
    ...(hibernateAfterMs === undefined ? {} : { hibernateAfterMs }),
    inheritedEnv: env,
  }
}

/** 開発用のインスタンスの設定。ポートも帯の起点も渡されていなければ、常駐のサーバの帯に入らないよう空きポートにする。 */
export function readDevelopmentConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const config = readConfig(env)
  const portGiven = [ENV_NAMES.viewPort, ENV_NAMES.viewPortFallbackBase].some(
    ({ name }) => nonBlankString(env[name]) !== undefined,
  )
  return portGiven ? config : { ...config, viewPort: { kind: "explicit", port: 0 } }
}

/** 固定の時計があれば休止しない。次に ms の指定、最後に分の設定（`0` で休止しない）。 */
function readHibernateAfterMs(
  env: Readonly<Record<string, string | undefined>>,
  fixedClock?: Temporal.Instant,
): number | undefined {
  if (fixedClock !== undefined) {
    return undefined
  }
  const ms = parsePositiveInteger(env[ENV_NAMES.hibernateAfterMs.name])
  if (ms !== undefined) {
    return ms
  }
  const minutes = readHibernateAfterMinutes(env[ENV_NAMES.hibernateAfterMinutes.name])
  return minutes === 0 ? undefined : minutes * 60_000
}

function readHibernateAfterMinutes(value?: string): number {
  return value?.trim() === "0"
    ? 0
    : (parsePositiveInteger(value) ?? DEFAULT_HIBERNATE_AFTER_MINUTES)
}

function readCharacterSource(value?: string): CharacterSource {
  const path = nonBlankString(value)?.trim()
  return path === undefined ? { kind: "bundled" } : { kind: "directory", path }
}

function parseToolNames(value?: string): readonly string[] {
  const trimmed = nonBlankString(value)?.trim()
  if (trimmed === undefined) {
    return DEFAULT_DISALLOWED_TOOLS
  }
  if (trimmed === "none") {
    return []
  }
  return commaSeparated(trimmed)
}

/** カンマ区切りの並び。空の項は落とす。 */
function commaSeparated(value: string): readonly string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "")
}

function readHost(env: Readonly<Record<string, string | undefined>>): HostKind {
  const value = env[ENV_NAMES.host.name]?.trim()
  if (value === "cmux" || value === "browser" || value === "none") {
    return value
  }

  return nonBlankString(env[CMUX_WORKSPACE_ID_ENV_NAME]) === undefined ? "browser" : "cmux"
}

function parsePositiveInteger(value?: string): number | undefined {
  const trimmed = nonBlankString(value)?.trim()
  if (trimmed === undefined || !/^\d+$/.test(trimmed)) {
    return undefined
  }
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

function parseInstant(value?: string): Temporal.Instant | undefined {
  const trimmed = nonBlankString(value)?.trim()
  if (trimmed === undefined) {
    return undefined
  }
  try {
    return Temporal.Instant.from(trimmed)
  } catch {
    // 時刻として読めない設定値は未設定と同じに扱う
    return undefined
  }
}
