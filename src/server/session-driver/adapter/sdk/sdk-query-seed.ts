// `query()` に渡す `options` のうち `mcpServers` / `canUseTool`（クロージャが要る）を除いた部分を組み立てる。

import type { SdkPluginConfig, SettingSource } from "@anthropic-ai/claude-agent-sdk"

import type { EffortLevel, PermissionMode } from "../../../../shared/session/run-setting-value.ts"
import { bundledFilePath } from "../../../adapter/bundled-path.ts"
import { tsukumoHomePath } from "../../../adapter/tsukumo-home.ts"
import { tsukumoServerAllowName } from "../../../core/tsukumo-tool-name.ts"
import type { SessionDriverOptions } from "../../core/session-driver.ts"
import { childProcessEnv } from "../../core/visible-output-nudge.ts"
import { figurePluginDir, workflowPluginDir } from "../workflow-plugin.ts"

/** `query()` の `options` のうち、`mcpServers` / `canUseTool`（クロージャが要る）を除いた部分。 */
export type QuerySeedOptions = {
  readonly cwd: string
  /**
   * 読む設定ファイルの出どころ。作業ディレクトリを Claude Code が信頼していないときは、利用者の設定（`user`）だけに絞る。
   * 絞らないと、見知らぬリポジトリの `.claude/settings.json`・`settings.local.json` のフック・許可の規則・環境変数が、信頼の確認を経ずに子プロセスで効く（SDK で起こした Claude Code は信頼の確認を出さない）。
   * 信頼しているときは undefined で、SDK の既定どおり全部を読む。
   * `docs/coding-standards.md`「「無いかもしれない」値」の例外1。
   */
  readonly settingSources?: SettingSource[]
  /**
   * cwd の外で、許可を聞かずに読める場所。キャラクターパックの保存先（`~/.tsukumo/characters/`）だけ。
   * 雑談の画面には許可の問い合わせが出ないので、無いと cwd の外の読み取りは答えが来ないまま止まる。
   * 会話のアーカイブなどホームのほかの保存先は含めない。
   */
  readonly additionalDirectories: string[]
  readonly includePartialMessages: true
  /** 委譲先の `task_progress` に `summary`（進みの1行）を載せさせる。 */
  readonly agentProgressSummaries: true
  readonly systemPrompt: {
    readonly type: "preset"
    readonly preset: "claude_code"
    readonly append: string
  }
  readonly permissionMode: PermissionMode
  /**
   * 起こしたあとに帯から「全部許す」へ切り替えられるようにする。
   * 無いと SDK が `setPermissionMode("bypassPermissions")` を断る。起こすときのモードは `permissionMode` のまま。
   */
  readonly allowDangerouslySkipPermissions: true
  readonly model: string
  readonly effort: EffortLevel
  /**
   * 続きから始めるセッションのID。新規に起こすときは undefined（SDK 側は省略と同じ扱い）。
   * `SessionDriverOptions.start` を `query()` 自身の語彙（`resume?: string`）へ畳んだ値で、外の世界（SDK）の形をそのまま写す。
   * `docs/coding-standards.md`「「無いかもしれない」値」の例外1。
   */
  readonly resume?: string
  /**
   * `language`: ターンの最後の応答が空だと Claude Code が差し込む催促（`[Your previous response had no visible output. ...]`）への返事が、指定なしだと日本語の依頼でも英語に滑るための保険。
   * 値は固定で、キャラクターパックや利用者から変える口は作らない。
   *
   * `permissions.allow`: 自動判定（分類器）の前で許可するツール。tsukumo のプロセス内の MCP サーバ全体だけ。
   * 取り込んだプラグインや外の MCP サーバは載せない。
   * `allowedTools` に載せても効き目は同じだが、`canUseTool` と併せると SDK が起動のたびに警告（`CLAUDE_SDK_CAN_USE_TOOL_SHADOWED`）を出すので、設定の許可の規則として渡す。
   */
  readonly settings: {
    readonly language: "japanese"
    readonly permissions: { readonly allow: string[] }
  }
  /**
   * 子プロセスの環境変数。
   * 渡すと tsukumo 自身の環境と混ざらず丸ごと置き換わるので、引き継いだ環境に Claude Code の催促を止める変数を足したもの（`childProcessEnv`）を渡す。
   */
  readonly env: Readonly<Record<string, string | undefined>>
  /** 文脈から消す組み込みツール。 */
  readonly disallowedTools: string[]
  /** セッションに載せるプラグイン。同梱の `plugin/`（`tsukumo:token-usage-diet`）と、取り込んだ tsukumo-plugins（`mountWorkflowPlugin` のときだけ）と、その図のプラグイン（`mountFigurePlugin` のときだけ）。 */
  readonly plugins: SdkPluginConfig[]
}

/**
 * `query()` に渡す `options` のうち、クロージャを含まない部分を組み立てる。
 *
 * モデル・effort・許可モードは呼び出し側から来る（覚えた既定）。
 * ここで定数に倒すと、歯車で変えた既定が起こし直しても効かない。
 * effort は対応しないモデル（`haiku` など）でも渡す。
 * `query()` 自身が対応の有無で読み分けるので、渡すかどうかをここでモデルごとに出し分けない。
 */
export function buildQuerySeedOptions(options: SessionDriverOptions): QuerySeedOptions {
  return {
    cwd: options.cwd,
    settingSources: options.folderTrusted ? undefined : ["user"],
    additionalDirectories: [tsukumoHomePath("characters")],
    includePartialMessages: true,
    agentProgressSummaries: true,
    systemPrompt: { type: "preset", preset: "claude_code", append: options.systemPromptAppend },
    permissionMode: options.permissionMode,
    allowDangerouslySkipPermissions: true,
    model: options.model,
    effort: options.effort,
    resume: options.start.kind === "resume" ? options.start.sessionId : undefined,
    settings: { language: "japanese", permissions: { allow: [tsukumoServerAllowName()] } },
    env: childProcessEnv(options.inheritedEnv),
    disallowedTools: options.mode.kind === "work" ? [...options.disallowedTools] : [],
    plugins: [
      { type: "local", path: bundledFilePath("plugin") },
      ...(options.mountWorkflowPlugin
        ? [{ type: "local" as const, path: workflowPluginDir() }]
        : []),
      ...(options.mountFigurePlugin ? [{ type: "local" as const, path: figurePluginDir() }] : []),
    ],
  }
}
