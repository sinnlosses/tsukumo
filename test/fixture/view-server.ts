// 会話は流さない（配るのはページ・同梱物・立ち絵と、架空のファイル一覧だけ）。

import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"

import { createSessionRegistry } from "../../src/server/session/core/session-registry.ts"
import type { SessionReadEndpoint } from "../../src/server/view-server/adapter/rpc-bridge.ts"
import type {
  FindArchivedReportImage,
  FindReportImage,
  ServeCharacterAsset,
  ServeItemAsset,
} from "../../src/server/view-server/adapter/server-port.ts"
import {
  createStartupToken,
  startViewServer,
  type ViewServer,
  type ViewServerOptions,
} from "../../src/server/view-server/adapter/server.ts"
import { UNREADABLE_FILE_EXCERPT } from "../../src/shared/repository/file-excerpt.ts"
import { RPC_PATH, type RpcClient } from "../../src/shared/rpc.ts"
import {
  foldGearPreferences,
  type FoldedGearPreferences,
} from "../../src/shared/session/gear-preference.ts"
import { UNAVAILABLE_SESSION_DIGEST } from "../../src/shared/session/session-digest.ts"
import type { SessionSlot } from "../../src/shared/session/session-slot.ts"
import { UNAVAILABLE_SESSION_TURN_LIST } from "../../src/shared/session/session-turn-list.ts"
import { UNAVAILABLE_CONTEXT_USAGE } from "../../src/shared/usage/context-usage.ts"
import { UNAVAILABLE_PLAN_USAGE } from "../../src/shared/usage/plan-usage.ts"
import { EMPTY_TOKEN_USAGE_SUMMARY } from "../../src/shared/usage/token-usage-summary.ts"
import { SESSION_SLOT_HEADER_NAME } from "../../src/shared/view-server/session-socket.ts"
import { createRpcRouter, type RpcRouterPorts } from "../../src/wiring/router.ts"

export const TOKEN = createStartupToken()

/** ブラウザ側スクリプトの代役。本物のビルドはしない（テストから `vite build` を起こさない）。 */
export const TEST_UI_SCRIPT = "/* テスト用の ui スクリプト */"

/** CSS の代役。本物のビルドはしない。 */
export const TEST_STYLE_SHEET = "/* テスト用の CSS */"

export const TEST_ETAG = '"test-etag"'

/** `import()` で分けたチャンクの代役。 */
export const TEST_CHUNK_NAME = "markdown-renderer.js"
export const TEST_CHUNK = "/* テスト用のチャンク */"

/**
 * 手続きの口の代役。既定では、ファイル一覧は空（git リポジトリでないとき）、集計は記録が1件も
 * 無い期間、内訳は取れない（セッションがまだ繋がっていない）、成果と暦は「main が読めない」。
 * 個々のテストが必要な分だけ上書きする。
 */
export const EMPTY_RPC_PORTS = {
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
} satisfies RpcRouterPorts

/**
 * `/character/<pack>/<file>` を配る係の代役。既定では何も配らない（404）。個々のテストが必要な分だけ
 * 上書きする（`readCharacterAsset` の代役）。
 */
export function noCharacterAsset(): undefined {
  return undefined
}

/** `/item/<file>` を配る係の代役。既定では何も配らない（404）。 */
export function noItemAsset(): undefined {
  return undefined
}

/** 棚の代役。既定では何も置いていない（どの id を引いても無い）。 */
export function noPromptImage(): undefined {
  return undefined
}

export function noReportImage(): undefined {
  return undefined
}

/** 端末からの頼みを送らないテストに渡す受け手。 */
export function unusedResidentReceiver(): Promise<never> {
  return Promise.reject(new Error("端末からの頼みは使わない"))
}

export function startView(
  serveCharacterAsset: ServeCharacterAsset = noCharacterAsset,
  findPromptImage: (id: string) => string | undefined = noPromptImage,
  rpcPorts: Partial<RpcRouterPorts> = {},
  findReportImage: FindReportImage = noReportImage,
  onRuntimeError: (error: unknown) => void = () => {},
  serveItemAsset: ServeItemAsset = noItemAsset,
  readGearPreferences: () => FoldedGearPreferences = () => foldGearPreferences({}),
  sessions: ViewServerOptions["sessions"] = createSessionRegistry<SessionReadEndpoint>(),
  findArchivedReportImage: FindArchivedReportImage = noReportImage,
): Promise<ViewServer> {
  return startViewWith({
    serveCharacterAsset,
    serveItemAsset,
    findPromptImage,
    findReportImage,
    findArchivedReportImage,
    sessions,
    sessionlessRpcRouter: createRpcRouter({ ...EMPTY_RPC_PORTS, ...rpcPorts }),
    onRuntimeError,
    readGearPreferences,
  })
}

/** 手続きの口だけを差し替えて起こす。 */
export function startViewWithRpc(rpcPorts: Partial<RpcRouterPorts>): Promise<ViewServer> {
  return startView(noCharacterAsset, noPromptImage, rpcPorts)
}

/** ブラウザと同じ型付きの client（起動トークンを `?t=` に、番号をヘッダに載せる。無ければ付けない）。 */
export function rpcClientOf(server: ViewServer, token?: string, slot?: SessionSlot): RpcClient {
  const url = new URL(`${viewOrigin(server)}${RPC_PATH}`)
  if (token !== undefined) {
    url.searchParams.set("t", token)
  }
  return createORPCClient(
    new RPCLink({
      url: url.toString(),
      headers: slot === undefined ? {} : { [SESSION_SLOT_HEADER_NAME]: String(slot) },
    }),
  )
}

/** 手続きを生の `POST` で呼ぶ（client が送らない形・ヘッダを確かめるため）。 */
export function postRpc(
  server: ViewServer,
  procedurePath: string,
  init: {
    readonly body?: string
    readonly origin?: string
    readonly slot?: string
    readonly token?: string
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (init.origin !== undefined) {
    headers["origin"] = init.origin
  }
  if (init.slot !== undefined) {
    headers[SESSION_SLOT_HEADER_NAME] = init.slot
  }
  return fetch(`${viewOrigin(server)}${RPC_PATH}/${procedurePath}?t=${init.token ?? TOKEN}`, {
    method: "POST",
    headers,
    body: init.body ?? "{}",
  })
}

/** 渡した口のほかは代役のまま起こす。 */
export async function startViewWith(options: Partial<ViewServerOptions>): Promise<ViewServer> {
  const server = await startViewServer(
    { kind: "port", port: 0 },
    {
      ui: () => ({
        kind: "bundle",
        bundle: {
          uiScript: Buffer.from(TEST_UI_SCRIPT),
          styleSheet: Buffer.from(TEST_STYLE_SHEET),
          chunks: new Map([[TEST_CHUNK_NAME, Buffer.from(TEST_CHUNK)]]),
          etag: TEST_ETAG,
        },
      }),
      serveCharacterAsset: noCharacterAsset,
      serveItemAsset: noItemAsset,
      findPromptImage: noPromptImage,
      findReportImage: noReportImage,
      findArchivedReportImage: noReportImage,
      sessions: createSessionRegistry<SessionReadEndpoint>(),
      sessionlessRpcRouter: createRpcRouter(EMPTY_RPC_PORTS),
      receiveResidentRequest: unusedResidentReceiver,
      token: TOKEN,
      onRuntimeError: () => {},
      readGearPreferences: () => foldGearPreferences({}),
      ...options,
    },
  )
  trackView(server)
  return server
}

/** 各ファイルの `afterEach` に渡す。`startView` と `trackView` で起こしたサーバを閉じる。 */
export async function closeRunningView(): Promise<void> {
  await runningView?.close()
  runningView = undefined
}

/** `startViewServer` を直に呼んだテストが、起こしたサーバを `closeRunningView` で閉じてもらう。 */
export function trackView(server: ViewServer): void {
  runningView = server
}

export function viewOrigin(server: ViewServer): string {
  return new URL(server.layoutUrl).origin
}

let runningView: ViewServer | undefined
