// 駆動の組み立てを試すテストが使う、何もしない口で埋めた `SessionDriverOptions`。

import type { SessionDriverOptions } from "../../src/server/session-driver/core/session-driver.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../src/shared/session/session-default.ts"
import { WORK_MODE } from "./sdk-tool.ts"

export function sessionDriverOptions(
  given: Partial<SessionDriverOptions> = {},
): SessionDriverOptions {
  return {
    cwd: "/tmp/tsukumo-test",
    folderTrusted: true,
    expressions: [{ name: "default", role: "通常", label: "通常" }],
    permissionMode: BUILTIN_SESSION_DEFAULT.permissionMode,
    model: BUILTIN_SESSION_DEFAULT.model,
    effort: BUILTIN_SESSION_DEFAULT.effort,
    systemPromptAppend: "（テスト用の追記。会話の内容は含まない）",
    start: { kind: "new" },
    tag: "tsukumo-test",
    onSessionMarked: () => {},
    onSessionTitled: () => {},
    mode: WORK_MODE,
    disallowedTools: [],
    turnStepLimit: 200,
    progressNudgeSilence: "5m",
    inheritedEnv: {},
    claudeConfigDir: undefined,
    mountWorkflowPlugin: false,
    mountFigurePlugin: false,
    workflowTw: "tw",
    userPlainWords: () => [],
    onEvent: () => {},
    now: () => 0,
    diagnose: () => {},
    ...given,
  }
}
