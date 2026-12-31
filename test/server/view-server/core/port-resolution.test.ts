import { describe, expect, it } from "vitest"

import type { ResolvedViewPort } from "../../../../src/server/core/view-port.ts"
import type { ViewUi } from "../../../../src/server/view-server/adapter/server-port.ts"
import {
  startViewServer,
  type ViewServer,
  type ViewServerOptions,
} from "../../../../src/server/view-server/adapter/server.ts"
import {
  startOnResolvedPort,
  VIEW_PORT_FALLBACK_ATTEMPTS,
} from "../../../../src/server/view-server/core/port-resolution.ts"
import { UNREADABLE_FILE_EXCERPT } from "../../../../src/shared/repository/file-excerpt.ts"
import { foldGearPreferences } from "../../../../src/shared/session/gear-preference.ts"
import { UNAVAILABLE_SESSION_DIGEST } from "../../../../src/shared/session/session-digest.ts"
import { UNAVAILABLE_SESSION_TURN_LIST } from "../../../../src/shared/session/session-turn-list.ts"
import { UNAVAILABLE_CONTEXT_USAGE } from "../../../../src/shared/usage/context-usage.ts"
import { UNAVAILABLE_PLAN_USAGE } from "../../../../src/shared/usage/plan-usage.ts"
import { EMPTY_TOKEN_USAGE_SUMMARY } from "../../../../src/shared/usage/token-usage-summary.ts"
import { createRpcRouter } from "../../../../src/wiring/router.ts"
import { closeNetServer, listenOnEphemeralPort, portOf } from "../../../fixture/net-server.ts"
import { unusedResidentReceiver } from "../../../fixture/view-server.ts"

/** 配るものの中身はここでは見ない（確かめるのはどのポートで listen したかだけ）。 */
const emptyViewUi: ViewUi = {
  kind: "bundle",
  bundle: {
    uiScript: Buffer.alloc(0),
    styleSheet: Buffer.alloc(0),
    chunks: new Map(),
    etag: '"x"',
  },
}

/** 同じく、配るものの中身は見ない（素材もファイル一覧も集計も空で足りる）。 */
const emptyViewServerOptions: ViewServerOptions = {
  ui: () => emptyViewUi,
  serveCharacterAsset: () => undefined,
  serveItemAsset: () => undefined,
  findPromptImage: () => undefined,
  findReportImage: () => undefined,
  findArchivedReportImage: () => undefined,
  sessions: { entries: () => [], find: () => undefined },
  sessionlessRpcRouter: createRpcRouter({
    listRepositoryFiles: () => Promise.resolve({ paths: [], omittedCount: 0 }),
    readFileExcerpt: () => Promise.resolve(UNREADABLE_FILE_EXCERPT),
    readCodeBlockStart: () => Promise.resolve({ kind: "unknown" }),
    refreshTasks: () => Promise.resolve(),
    readIntakeRequest: () => Promise.resolve({ kind: "none" }),
    projectName: () => "架空のプロジェクト",
    stateFilePath: () => "~/.tsukumo/state.json",
    readTokenUsageSummary: () => EMPTY_TOKEN_USAGE_SUMMARY,
    readContextUsage: () => Promise.resolve(UNAVAILABLE_CONTEXT_USAGE),
    readAutoMemoryDirectory: () => Promise.resolve({ kind: "missing" }),
    readPlanUsage: () => Promise.resolve(UNAVAILABLE_PLAN_USAGE),
    readSessionDigest: () => Promise.resolve(UNAVAILABLE_SESSION_DIGEST),
    readSessionTurns: () => Promise.resolve(UNAVAILABLE_SESSION_TURN_LIST),
    listSessionReports: () => Promise.resolve({ kind: "unreadable" }),
    readOccupiedSessionIds: () => Promise.resolve([]),
    readAchievementDay: () => Promise.resolve({ kind: "ok", achievement: { kind: "unknown" } }),
    readAchievementCalendar: () => Promise.resolve({ kind: "ok", calendar: { kind: "unknown" } }),
    readDiaryIndex: () => Promise.resolve([]),
    writeDiaryReply: () => Promise.resolve("saved"),
    readArchitectureMapView: () => Promise.resolve({ kind: "absent" }),
    readArchitectureMapBoxes: () => Promise.resolve({ kind: "absent" }),
    readArchitectureMapChanges: () => Promise.resolve({ kind: "absent" }),
    markArchitectureMapViewed: () => Promise.resolve({ kind: "failed" }),
    readWorktreeList: () =>
      Promise.resolve({ home: "/架空のホーム", repositories: [], placements: [] }),
    readWorktreeStates: () => Promise.resolve([]),
    addProject: () => Promise.resolve({ kind: "refused", reason: "架空の断り" }),
    removeProject: () => Promise.resolve({ kind: "refused", reason: "架空の断り" }),
    chooseProjectFolder: () => Promise.resolve({ kind: "cancelled" }),
    readRecentProjects: () => Promise.resolve([]),
    hasNewVersion: () => Promise.resolve(false),
    readCreationChoices: () => Promise.resolve([]),
    createWorktree: () => Promise.resolve({ kind: "refused", reason: "架空の断り" }),
    dismissWorktreeCreation: () => {},
    inspectWorktree: () => Promise.resolve({ kind: "refused", reason: "架空の断り" }),
    removeWorktree: () => Promise.resolve({ kind: "kept", reason: "架空の断り" }),
    readUserPlainWords: () => [],
    listArchivedReports: () => Promise.resolve({ kind: "listed", rows: [] }),
    readArchivedReport: () => Promise.resolve({ kind: "missing" }),
    readWorkflowEntries: () => Promise.resolve([]),
    readWorkflowSetting: () =>
      Promise.resolve({
        kind: "unavailable",
        repository: { worktreeName: "架空のプロジェクト", configPath: "/架空/.tw/config.toml" },
        reason: "tw-missing",
        detail: "PATH の tw",
      }),
  }),
  receiveResidentRequest: unusedResidentReceiver,
  token: "架空の起動トークン",
  onRuntimeError: () => {},
  readGearPreferences: () => foldGearPreferences({}),
}

/** `node:http` の `listen` が投げるエラーに似せた、`code` 付きのエラーを作る。 */
function errnoError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`listen ${code}: ダミー`), { code })
}

describe("startOnResolvedPort（決定的：ダミーの start 関数）", () => {
  it.each([
    ["明示指定は EADDRINUSE でも", { kind: "explicit", port: 12345 }, "EADDRINUSE"],
    ["既定指定でも EADDRINUSE 以外（EACCES など）は", { kind: "default", port: 20000 }, "EACCES"],
  ] as const)("%sずらさず一度しか試さず、そのまま失敗を返す", async (_, resolution, code) => {
    let calls = 0

    const result = await startOnResolvedPort(resolution, (port) => {
      calls += 1
      expect(port).toBe(resolution.port)
      return Promise.reject(errnoError(code))
    })

    expect(calls).toBe(1)
    expect(result.kind).toBe("failed")
  })

  it("既定指定は EADDRINUSE のあいだ次のポートへずらし、空いた時点で成功する", async () => {
    const tried: number[] = []
    const resolution: ResolvedViewPort = { kind: "default", port: 20000 }

    const result = await startOnResolvedPort(resolution, (port) => {
      tried.push(port)
      if (tried.length < 3) {
        return Promise.reject(errnoError("EADDRINUSE"))
      }
      return Promise.resolve({ port })
    })

    expect(tried).toEqual([20000, 20001, 20002])
    expect(result).toEqual({ kind: "ok", server: { port: 20002 } })
  })

  it("上限まで全部 EADDRINUSE なら、試した範囲を含む理由付きで失敗を返す", async () => {
    let calls = 0
    const resolution: ResolvedViewPort = { kind: "default", port: 30000 }

    const result = await startOnResolvedPort(resolution, () => {
      calls += 1
      return Promise.reject(errnoError("EADDRINUSE"))
    })

    expect(calls).toBe(VIEW_PORT_FALLBACK_ATTEMPTS)
    expect(result.kind).toBe("failed")
    if (result.kind === "failed") {
      expect(result.reason).toContain("30000")
      expect(result.reason).toContain(String(30000 + VIEW_PORT_FALLBACK_ATTEMPTS - 1))
    }
  })
})

describe("startOnResolvedPort（実際に OS のポートを塞いで確かめる）", () => {
  it("既定ポートが実際に塞がっていたら、次のポートで本物の startViewServer が listen する", async () => {
    const blocker = await listenOnEphemeralPort()
    const blockedPort = portOf(blocker)
    let started: ViewServer | undefined = undefined

    try {
      const result = await startOnResolvedPort({ kind: "default", port: blockedPort }, (port) =>
        startViewServer({ kind: "port", port }, emptyViewServerOptions),
      )

      expect(result.kind).toBe("ok")
      if (result.kind === "ok") {
        started = result.server
        expect(started.port).toBeGreaterThan(blockedPort)
        expect(started.layoutUrl).toContain(`:${String(started.port)}`)
      }
    } finally {
      await started?.close()
      await closeNetServer(blocker)
    }
  })
})
