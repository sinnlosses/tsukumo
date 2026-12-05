// `query()` に渡す `options` のうち `mcpServers` / `canUseTool`（クロージャが要る）を除いた部分と、
// `Stop`・`PreToolUse`・`PostToolUse`・`PermissionDenied` などのフックの登録を組み立てる。

import type {
  BaseHookInput,
  HookCallbackMatcher,
  HookEvent,
  HookInput,
  SdkPluginConfig,
  SettingSource,
  StopHookInput,
} from "@anthropic-ai/claude-agent-sdk"

import { toolSummaryInput } from "../../../../shared/session-driver/tool-summary-field.ts"
import {
  type EffortLevel,
  isEffortLevel,
  isPermissionMode,
  type PermissionMode,
} from "../../../../shared/session/run-setting-value.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { parseToolUseId } from "../../../../shared/session/tool-use-id.ts"
import type { LatestWorkPlan } from "../../../../shared/session/work-plan.ts"
import { bundledFilePath } from "../../../adapter/bundled-path.ts"
import { tsukumoHomePath } from "../../../adapter/tsukumo-home.ts"
import {
  PHASE_RESULT_TOOL_NAME,
  tsukumoServerAllowName,
  tsukumoToolFullName,
} from "../../../core/tsukumo-tool-name.ts"
import type { ReportGate } from "../../../report/core/prompt/report-tool.ts"
import { judgePhaseResultCaller } from "../../../work-plan/core/phase-result-tool.ts"
import {
  GATE_EXEMPT_TOOL_NAMES,
  GATE_EXEMPT_TOOL_PREFIX,
  isGatedTool,
  judgeEditAgainstMissingPlan,
  judgeToolAgainstGate,
  judgeWorkflowPhaseIds,
} from "../../../work-plan/core/work-plan-gate.ts"
import { pinToBackground } from "../../core/background-delegation.ts"
import { rewriteBashCommand } from "../../core/bash-command-rewrite.ts"
import type { CallReview } from "../../core/call-review.ts"
import type { DenialGrants } from "../../core/denial-grant.ts"
import type { ExternalToolMark } from "../../core/external-tool-mark.ts"
import type { SessionDriverOptions, SessionMode } from "../../core/session-driver.ts"
import {
  type ToolHookClock,
  type ToolHookDurationLap,
  toolHookDurationTool,
} from "../../core/tool-hook-clock.ts"
import { childProcessEnv } from "../../core/visible-output-nudge.ts"
import { figurePluginDir, workflowPluginDir } from "../workflow-plugin.ts"
import { matcherExcluding } from "./hook-matcher.ts"
import { waitForQueuedMessages } from "./queued-message-wait.ts"
import { isInSubagent, toAskOutput, toPreToolUseOutput } from "./sdk-hook-output.ts"

const GATE_MATCHER = matcherExcluding(GATE_EXEMPT_TOOL_NAMES, GATE_EXEMPT_TOOL_PREFIX)

/**
 * 一度だけの許可を照らすフックの matcher。委譲ゲートと同じく読み取りと tsukumo のツールを外し、`Bash` も外す（`Bash` は差し替えのフックが照らす）。
 */
const GRANT_REVIEW_MATCHER = matcherExcluding(
  [...GATE_EXEMPT_TOOL_NAMES, "Bash"],
  GATE_EXEMPT_TOOL_PREFIX,
)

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
   * cwd の外で、許可を聞かずに読める場所。キャラクターパックの置き場（`~/.tsukumo/characters/`）だけ。
   * 雑談の画面には許可の問い合わせが出ないので、無いと cwd の外の読み取りは答えが来ないまま止まる。
   * 会話のアーカイブなどホームのほかの置き場は含めない。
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
   * ターンの最後の応答が空だと Claude Code が差し込む催促（`[Your previous response had no visible output. ...]`）への返事が、指定なしだと日本語の依頼でも英語に滑るための保険。
   * 値は固定で、キャラクターパックや利用者から変える口は作らない。
   */
  readonly settings: { readonly language: "japanese" }
  /**
   * 子プロセスの環境変数。
   * 渡すと tsukumo 自身の環境と混ざらず丸ごと置き換わるので、引き継いだ環境に Claude Code の催促を止める変数を足したもの（`childProcessEnv`）を渡す。
   */
  readonly env: Readonly<Record<string, string | undefined>>
  /**
   * 自動判定（分類器）の前で許可するツール。tsukumo のプロセス内の MCP サーバ全体だけ。
   * 取り込んだプラグインや外の MCP サーバは載せない。
   */
  readonly allowedTools: string[]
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
    settings: { language: "japanese" },
    env: childProcessEnv(options.inheritedEnv),
    allowedTools: [tsukumoServerAllowName()],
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

/**
 * `PreToolUse` フックを、当てるツールごとの matcher に分けて登録する。
 * 読み取り（`Read`・`Grep`・`Glob`・`ToolSearch`）と `phase_result` 以外の tsukumo のツールには、ワークフロースクリプトの手順のフックのほかは当たらない。
 * 1つのツールに当たった matcher のフックは並んで走り、どれかの `deny` が勝つ。
 *
 * - ワークフロースクリプトの手順（matcher なし）: サブエージェントの中の呼び出しなら `agent_id` を添えた `workflow-step-started` を `onEvent` へ流す。入力は要約に使う欄だけに絞る。
 *   ワークフロースクリプトの agent かは畳み込みが `agent_id` で決める
 * - 委譲ゲート（読み取りと tsukumo のツール以外）: 外部由来の印を立て、委譲ゲート（`judgeToolAgainstGate`）で拒む。
 *   印は結果のフック（{@link postToolUseHooks}）でも立てる
 * - `mcp__tsukumo__phase_result`: メインの呼び出しを拒み、ワークフロースクリプトの agent の段を `step` に補う（`judgePhaseResultCaller`）
 * - `Edit|Write`: `planMissing` が真のあいだ、メインの呼び出しを拒む（`judgeEditAgainstMissingPlan`。渡さなければ登録しない）
 * - `Agent`: メインの明示の `run_in_background: false` だけを背景へ差し替える（許可を添える）
 * - `Bash`: `permission_mode` が `auto` でなければ、`command` を `rewriteBash` が返した短い出力の版へ差し替える（入力の差し替えだけ。サブエージェントの中の呼び出しも対象）
 * - 一度だけの許可（`Bash` はその差し替えのあと、ほかは委譲ゲートと同じ範囲から `Bash` を除いた matcher）: 呼び出しを `reviewByGrant` で印と照らし、当たれば `ask` を返して `canUseTool` へ回す。
 *   `Bash` は差し替えの前と後の両方の入力で照らす（拒否が見た入力と打ち直しの入力が、どちらの版でもずれないように）。
 *   差し替えと照合を同じフックで順に行うのは、別のフックに分けると並んで走り、差し替え後の入力が見えないため
 *
 * 委譲ゲートと `phase_result` のフックは、所要を測るために呼ばれた時刻を `hookClock` に控える。
 * サブエージェント内の呼び出しかは、{@link isInSubagent} で真偽に畳んでから渡す。
 *
 * 委譲ゲートの印を読む前に、拒む側に当たったときだけ {@link waitForQueuedMessages} で待つ。
 */
export function preToolUseHooks(
  gateRaised: () => boolean,
  bandPosition: () => string,
  externalToolMark: Pick<ExternalToolMark, "observeTool">,
  rewriteBash: (command: string) => Promise<string | undefined>,
  planMissing: (() => boolean) | undefined,
  hookClock: Pick<ToolHookClock, "started">,
  onEvent: (event: SessionEvent) => void,
  latestPlan: () => LatestWorkPlan,
  workflowAgentPhase: CallReview["workflowAgentPhase"],
  reviewByGrant: DenialGrants["review"],
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    PreToolUse: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse" || input.agent_id === undefined) {
              return {}
            }
            const toolUseId = parseToolUseId(input.tool_use_id)
            if (toolUseId !== undefined) {
              onEvent({
                kind: "workflow-step-started",
                agentId: input.agent_id,
                toolUseId,
                name: input.tool_name,
                input: toolSummaryInput(input.tool_name, input.tool_input),
              })
            }
            return {}
          },
        ],
      },
      {
        matcher: GATE_MATCHER,
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            hookClock.started(input.tool_use_id)
            // 背景へ回った（detached の）結果では Claude Code が PostToolUse を呼ばずに結果を返すので、ここでも印を立てる。
            externalToolMark.observeTool(input.tool_name)
            const inSubagent = isInSubagent(input)
            if (inSubagent || !isGatedTool(input.tool_name)) {
              return {}
            }
            await waitForQueuedMessages()
            const gated = judgeToolAgainstGate(input.tool_name, inSubagent, bandPosition())
            return toPreToolUseOutput(
              gated.kind === "deny" && gateRaised() ? gated : { kind: "allow" },
            )
          },
        ],
      },
      {
        matcher: tsukumoToolFullName(PHASE_RESULT_TOOL_NAME),
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            hookClock.started(input.tool_use_id)
            const plan = latestPlan()
            return toPreToolUseOutput(
              judgePhaseResultCaller({
                toolName: input.tool_name,
                ...(input.agent_id === undefined ? {} : { agentId: input.agent_id }),
                toolInput: input.tool_input,
                workflowAgentPhase,
                phaseIds: plan.kind === "planned" ? plan.phaseIds : [],
              }),
            )
          },
        ],
      },
      {
        matcher: "Workflow",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            return toPreToolUseOutput(
              judgeWorkflowPhaseIds(
                input.tool_name,
                input.tool_input,
                isInSubagent(input),
                latestPlan(),
              ),
            )
          },
        ],
      },
      ...(planMissing === undefined
        ? []
        : [
            {
              matcher: "Edit|Write",
              hooks: [
                async (input: HookInput) => {
                  if (input.hook_event_name !== "PreToolUse" || !planMissing()) {
                    return {}
                  }
                  return toPreToolUseOutput(
                    judgeEditAgainstMissingPlan(
                      input.tool_name,
                      isInSubagent(input),
                      filePathOf(input.tool_input),
                    ),
                  )
                },
              ],
            },
          ]),
      {
        matcher: "Agent",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            return toPreToolUseOutput(
              pinToBackground(input.tool_name, input.tool_input, isInSubagent(input)),
            )
          },
        ],
      },
      {
        matcher: GRANT_REVIEW_MATCHER,
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            return reviewByGrant(input.tool_name, [input.tool_input], input.tool_use_id) === "ask"
              ? toAskOutput()
              : {}
          },
        ],
      },
      {
        matcher: "Bash",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            const verdict = await rewriteBashCommand(
              input.tool_name,
              input.tool_input,
              rewriteBash,
              input.permission_mode,
            )
            const rewritten = verdict.kind === "rewrite" ? verdict.input : undefined
            const inputs =
              rewritten === undefined ? [input.tool_input] : [input.tool_input, rewritten]
            return reviewByGrant(input.tool_name, inputs, input.tool_use_id) === "ask"
              ? toAskOutput(rewritten)
              : toPreToolUseOutput(verdict)
          },
        ],
      },
    ],
  }
}

/**
 * matcher の無い `PostToolUse` と `PostToolUseFailure` のフックを1つずつ登録する。
 * どちらも、外部由来の印（`ExternalToolMark`）へサブエージェントの中の呼び出しも含めてツール名を渡し、
 * メインの呼び出しでは見届けた設定（{@link confirmedSettingEvents}）を流し、
 * `hookClock` に控えのあるツールでは PreToolUse のフックからツールが走り始めるまでの所要を `diagnose` へ渡す。
 * Claude Code はこのフックが返るのを待ってからツールの結果をモデルへ渡す（`updatedToolOutput` で結果を差し替えられる）ので、
 * 印は結果がモデルへ届くより先に立つ。
 */
export function postToolUseHooks(
  onEvent: (event: SessionEvent) => void,
  externalToolMark: Pick<ExternalToolMark, "observeTool">,
  hookClock: Pick<ToolHookClock, "finished">,
  diagnose: (lap: ToolHookDurationLap) => void,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const observe = (
    input: BaseHookInput & { readonly tool_name: string; readonly tool_use_id: string },
    hook: ToolHookDurationLap["hook"],
    toolMs?: number,
  ): void => {
    externalToolMark.observeTool(input.tool_name)
    const inSubagent = isInSubagent(input)
    if (!inSubagent) {
      confirmedSettingEvents(input).forEach(onEvent)
    }
    const toolUseId = parseToolUseId(input.tool_use_id)
    if (input.agent_id !== undefined && toolUseId !== undefined) {
      onEvent({
        kind: "workflow-step-finished",
        agentId: input.agent_id,
        toolUseId,
        failed: hook === "PostToolUseFailure",
      })
    }
    if (toolMs === undefined) {
      return
    }
    const lap = hookClock.finished(input.tool_use_id, toolMs)
    if (lap.kind === "measured") {
      diagnose({
        flow: "tool-hook-duration",
        tool: toolHookDurationTool(input.tool_name),
        inSubagent,
        hook,
        beforeToolMs: lap.beforeToolMs,
        toolMs,
      })
    }
  }
  return {
    PostToolUse: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name === "PostToolUse") {
              observe(input, "PostToolUse", input.duration_ms)
            }
            return {}
          },
        ],
      },
    ],
    PostToolUseFailure: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name === "PostToolUseFailure") {
              observe(input, "PostToolUseFailure", input.duration_ms)
            }
            return {}
          },
        ],
      },
    ],
  }
}

/**
 * 自動判定の拒否を受ける `PermissionDenied` フックを1つ登録する（サブエージェントの中の拒否も同じフックに来る。積むかは `deny` が決める）。
 * 入力（`tool_input`）は一度だけの許可の照合のために `deny` へ渡すだけで、イベントには載らない。
 * `retry` は返さない（モデルは拒否の文の指示で自分から打ち直す）。
 */
export function permissionDeniedHooks(
  deny: DenialGrants["deny"],
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    PermissionDenied: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PermissionDenied") {
              return {}
            }
            deny({
              toolUseId: input.tool_use_id,
              toolName: input.tool_name,
              input: input.tool_input,
              reason: input.reason,
              ...(input.agent_id === undefined ? {} : { agentId: input.agent_id }),
            })
            return {}
          },
        ],
      },
    ],
  }
}

/**
 * `Stop` フックを1つ登録する。
 * モードによらず常に登録する。effort と予約の数を読む口は仕事でも雑談でも要るが、`report` の関所（`createReportGate`）で止めるのは仕事のときだけ。
 * `SubagentStop` には載せない（サブエージェントの `report` は捨てるので、渡し直させても画面に出ない。effort もメインの手元の値だけを読めばよい）。
 *
 * 見届けた設定（{@link confirmedSettingEvents}）と予約された再開の数（{@link scheduledWakeupEvents}）は、ブロック判定より先に読む。
 * 実測は `docs/history/decision.md`「requirements.md 4.1 Claude Code の駆動（スパイクの実測）」。
 *
 * 関所の判定の前に {@link waitForQueuedMessages} で待つ（雑談のときはこの待ちも関所の判定も行わない）。
 */
export function stopHooks(
  mode: SessionMode,
  gate: ReportGate,
  onEvent: (event: SessionEvent) => void,
  onGateBlock: () => void,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    Stop: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "Stop") {
              return {}
            }
            confirmedSettingEvents(input).forEach(onEvent)
            scheduledWakeupEvents(input).forEach(onEvent)
            if (mode.kind !== "work") {
              return {}
            }
            await waitForQueuedMessages()
            const verdict = gate.verdict(input.stop_hook_active)
            if (verdict.kind !== "block") {
              return {}
            }
            onGateBlock()
            return { decision: "block", reason: verdict.reason }
          },
        ],
      },
    ],
  }
}

/**
 * フック入力の `effort.level` と `permission_mode` を、見届けた設定（`setting-confirmed`）にする。
 * 知らない値と、無いもの（effort に対応しないモデルでは `effort` ごと来ない）は出さない。
 */
function confirmedSettingEvents(input: BaseHookInput): readonly SessionEvent[] {
  const level = input.effort?.level
  const mode = input.permission_mode
  return [
    ...(level !== undefined && isEffortLevel(level)
      ? [{ kind: "setting-confirmed", setting: "effort", value: level } as const]
      : []),
    ...(mode !== undefined && isPermissionMode(mode)
      ? [{ kind: "setting-confirmed", setting: "permissionMode", value: mode } as const]
      : []),
  ]
}

/** `session_crons` の件数を `scheduled-wakeups-changed` にする。欄が無ければ出さない。予約の中身は会話の内容なので読まない。 */
function scheduledWakeupEvents(input: StopHookInput): readonly SessionEvent[] {
  return input.session_crons === undefined
    ? []
    : [{ kind: "scheduled-wakeups-changed", count: input.session_crons.length }]
}

function filePathOf(toolInput: unknown): string | undefined {
  if (typeof toolInput !== "object" || toolInput === null || !("file_path" in toolInput)) {
    return undefined
  }
  return typeof toolInput.file_path === "string" ? toolInput.file_path : undefined
}
