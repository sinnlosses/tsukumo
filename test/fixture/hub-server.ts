// ハブのサーバを架空の持ち主・受け手で待ち受けさせ、呼ばれ方を記録する。

import type { Server } from "node:http"

import { afterEach } from "vitest"

import { createHubServer, listen } from "../../scripts/hub/hub-server.ts"
import type { ReopenRequest } from "../../scripts/hub/reopen-hub.ts"
import type { HubChildState, PreparationReport } from "../../scripts/hub/room-slot.ts"
import type { RestartChildResult } from "../../scripts/hub/spawn-children.ts"
import type { WorktreeCreation } from "../../scripts/hub/worktree-create.ts"
import { CHILD_QUERY_NAME } from "../../src/browser/components/page/hub/domain/hub-route.ts"
import type { Host } from "../../src/server/host/core/host.ts"
import type { UiBundle } from "../../src/server/view-server/adapter/build/bundle.ts"
import type { AppearanceColorOverride } from "../../src/shared/session/gear-preference.ts"

export const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
export const LOG_PATH = "/架空/hub-log/1.log"

export const HOST = {
  showView: () => Promise.resolve({ kind: "failed", reason: "架空のホスト" }),
  openFile: () => Promise.resolve({ kind: "failed", reason: "ホストが none なので開かない" }),
} satisfies Host

export const HUB_CHUNK = Buffer.from("export const lazy = 1\n")

export const HUB_BUNDLE = {
  uiScript: Buffer.from("import('./lazy.js')\n"),
  styleSheet: Buffer.from("body { margin: 0 }\n"),
  chunks: new Map([["lazy.js", HUB_CHUNK]]),
  etag: `"fakeetag"`,
} satisfies UiBundle

/** 持ち主と受け手が呼ばれた引数。`prepared` は準備つきで起こした場所、`created` は作業ツリーの口に渡った中身。 */
export type HubCalls = {
  readonly reopened: ReopenRequest[]
  readonly started: string[]
  readonly prepared: { readonly cwd: string; readonly repositoryCwd: string }[]
  readonly created: WorktreeCreation[]
  readonly stopped: number[]
  readonly restarted: number[]
  readonly stopAll: number[]
}

const PREPARATION_REPORT = {
  step: () => {},
  log: () => {},
  signal: new AbortController().signal,
} satisfies PreparationReport

type StartHubOptions = {
  readonly stopping?: boolean
  readonly states?: readonly HubChildState[]
  readonly restart?: RestartChildResult
  readonly cwd?: string
  readonly host?: Host
  readonly readAppearanceColor?: () => AppearanceColorOverride
  readonly readListWidth?: () => number
}

type StartedHub = { readonly origin: string; readonly calls: HubCalls }

/** 呼んだ場所の各テストの後にサーバを閉じる。返す関数はハブを1つ待ち受けさせる。 */
export function useHubServers(): (options?: StartHubOptions) => Promise<StartedHub> {
  const servers: Server[] = []

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.closeAllConnections()
            server.close(resolve)
          }),
      ),
    )
  })

  return async (options = {}) => {
    const calls: HubCalls = {
      reopened: [],
      started: [],
      prepared: [],
      created: [],
      stopped: [],
      restarted: [],
      stopAll: [],
    }
    const states = options.states ?? []
    const server = createHubServer({
      key: FAKE_GRID_KEY,
      cwd: options.cwd ?? "/架空/ハブ",
      host: options.host ?? HOST,
      pageBundle: HUB_BUNDLE,
      readAppearanceColor: options.readAppearanceColor ?? (() => ({})),
      readListWidth: options.readListWidth ?? (() => 320),
      worktrees: {
        create: (creation) => {
          calls.created.push(creation)
          return Promise.resolve({ kind: "ready" })
        },
        inspect: () => Promise.reject(new Error("検査の口は呼ばれない")),
        remove: () => Promise.reject(new Error("削除の口は呼ばれない")),
      },
      children: {
        start: (cwd) => {
          calls.started.push(cwd)
          return { kind: "started", index: 9 }
        },
        startPrepared: (place, prepare) => {
          calls.prepared.push(place)
          void prepare(PREPARATION_REPORT)
          return { kind: "started", index: 10 }
        },
        stopChild: (index) => {
          calls.stopped.push(index)
          const known = states.some((state) => state.kind === "failed" && state.index === index)
          return Promise.resolve(known ? "dismissed" : "missing")
        },
        restartChild: (index) => {
          calls.restarted.push(index)
          return Promise.resolve(options.restart ?? { kind: "missing" })
        },
        states: () => states,
        revision: () => 7,
      },
      isStopping: () => options.stopping ?? false,
      onReopen: (request) => {
        calls.reopened.push(request)
        return Promise.resolve()
      },
      onStopAll: () => {
        calls.stopAll.push(1)
        return Promise.resolve()
      },
    })
    servers.push(server)
    const port = await listen(server)
    return { origin: `http://127.0.0.1:${String(port)}`, calls }
  }
}

/** ハブのページの `fetch` と同じく `Origin`（既定はハブ自身）を付けて POST する。 */
export function postFromPage(
  hubOrigin: string,
  path: string,
  options: { readonly origin?: string; readonly child?: number; readonly body?: unknown } = {},
): Promise<Response> {
  const target = new URL(path, hubOrigin)
  if (options.child !== undefined) {
    target.searchParams.set(CHILD_QUERY_NAME, String(options.child))
  }
  return fetch(target, {
    method: "POST",
    headers: { origin: options.origin ?? hubOrigin, "content-type": "application/json" },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
}
