import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import { afterEach, describe, expect, it, vi } from "vitest"

import { createSessionRegistry } from "../../../../src/server/session/core/session-registry.ts"
import {
  createRpcHandler,
  type SessionReadEndpoint,
} from "../../../../src/server/view-server/adapter/rpc-bridge.ts"
import type { ViewServer } from "../../../../src/server/view-server/adapter/server.ts"
import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"
import { requestWorktreeCreation } from "../../../../src/server/worktree/core/worktree-creation-run.ts"
import {
  inspectWorktree,
  removeWorktree,
  type WorktreeRemovalPorts,
} from "../../../../src/server/worktree/core/worktree-removal-run.ts"
import type { AchievementCalendar } from "../../../../src/shared/achievement/achievement-calendar.ts"
import type {
  AchievementDaySelection,
  DailyAchievement,
} from "../../../../src/shared/achievement/achievement.ts"
import { RPC_PATH, type RpcClient } from "../../../../src/shared/rpc.ts"
import type { SessionSlot } from "../../../../src/shared/session/session-slot.ts"
import {
  AUTO_MEMORY_SOURCE,
  type ContextUsageReport,
  UNAVAILABLE_CONTEXT_USAGE,
} from "../../../../src/shared/usage/context-usage.ts"
import {
  EMPTY_TOKEN_USAGE_SUMMARY,
  type TokenUsageDays,
  type TokenUsageSummary,
} from "../../../../src/shared/usage/token-usage-summary.ts"
import { SESSION_SLOT_HEADER_NAME } from "../../../../src/shared/view-server/session-socket.ts"
import type { RemoveWorktreeRequest } from "../../../../src/shared/worktree/worktree-removal.ts"
import { createRpcRouter, type RpcRouterPorts } from "../../../../src/wiring/router.ts"
import { readyContextUsage } from "../../../fixture/context-usage.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import {
  closeRunningView,
  EMPTY_RPC_PORTS,
  noCharacterAsset,
  noPromptImage,
  startView,
  TOKEN,
  viewOrigin,
} from "../../../fixture/view-server.ts"
import { fakeWorktreeRepository } from "../../../fixture/worktree-list.ts"

afterEach(closeRunningView)

const WORKTREE_REQUEST = {
  repository: "/架空/本体",
  name: "本体-2",
  branch: "本体-2",
  base: "main",
  install: false,
  startSession: true,
}

const removalRequestOf = (path: string): RemoveWorktreeRequest => ({
  path,
  discard: false,
  seen: { uncommittedDigest: "", uncommittedCount: 0, sessions: [] },
})

/** 手続きの口だけを差し替えて起こす。 */
function startViewWithRpc(rpcPorts: Partial<RpcRouterPorts>): Promise<ViewServer> {
  return startView(noCharacterAsset, noPromptImage, rpcPorts)
}

/** ブラウザと同じ型付きの client（起動トークンを `?t=` に、番号をヘッダに載せる。無ければ付けない）。 */
function rpcClientOf(server: ViewServer, token?: string, slot?: SessionSlot): RpcClient {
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

/** 番号 1・2 のセッションを並べて起こす。`contextUsage.report` の答えで件を見分ける。 */
async function startViewWithSessions() {
  const registry = createSessionRegistry<SessionReadEndpoint>()
  const add = (contextUsage: ContextUsageReport) =>
    registry.add(() =>
      Promise.resolve({
        readHandler: createRpcHandler(
          createRpcRouter({
            ...EMPTY_RPC_PORTS,
            readContextUsage: () => Promise.resolve(contextUsage),
          }),
        ),
      }),
    )
  const firstUsage = readyContextUsage({ totalTokens: 1_000 })
  const secondUsage = readyContextUsage({ totalTokens: 2_000 })
  const first = await add(firstUsage)
  const second = await add(secondUsage)
  const server = await startView(
    noCharacterAsset,
    noPromptImage,
    {},
    undefined,
    undefined,
    undefined,
    undefined,
    registry,
  )
  return {
    server,
    registry,
    first: { slot: first.slot, contextUsage: firstUsage },
    second: { slot: second.slot, contextUsage: secondUsage },
  }
}

/** 手続きを生の `POST` で呼ぶ（client が送らない形・ヘッダを確かめるため）。 */
function postRpc(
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

/** 手続きの呼び出しが投げた契約のエラーの `code` と `status`（投げなければ `undefined`）。 */
async function rpcErrorOf(
  call: Promise<unknown>,
): Promise<{ readonly code: string; readonly status: number } | undefined> {
  try {
    await call
    return undefined
  } catch (error) {
    return error instanceof ORPCError ? { code: error.code, status: error.status } : undefined
  }
}

describe("startViewServer", () => {
  describe("/rpc（読み取りの手続き）", () => {
    it("repository.listFiles は、候補のパスを並びで返す", async () => {
      const found = await startViewWithRpc({
        listRepositoryFiles: () =>
          Promise.resolve({ paths: ["src/cli.ts", "docs/architecture.md"], omittedCount: 3 }),
      })
      expect(await rpcClientOf(found, TOKEN).repository.listFiles()).toEqual({
        paths: ["src/cli.ts", "docs/architecture.md"],
        omittedCount: 3,
      })
      await found.close()
    })

    it("repository.fileExcerpt は、行の範囲を口へ渡して抜き書きを返す", async () => {
      const requests: unknown[] = []
      const excerpt = {
        kind: "excerpt",
        lines: [{ number: 12, text: "架空の行", truncated: false }],
        lineCount: 900,
      } as const
      const found = await startViewWithRpc({
        readFileExcerpt: (request) => {
          requests.push(request)
          return Promise.resolve(excerpt)
        },
      })
      const request = { kind: "lines", path: "src/cli.ts", startLine: 12, endLine: 12 } as const
      expect(await rpcClientOf(found, TOKEN).repository.fileExcerpt(request)).toEqual(excerpt)
      expect(requests).toEqual([request])
      // 終わりが頭より前の範囲は、口へ渡す前に契約が断る。
      await expect(
        rpcClientOf(found, TOKEN).repository.fileExcerpt({ ...request, endLine: 11 }),
      ).rejects.toThrow("Input validation failed")
      expect(requests).toHaveLength(1)
      await found.close()
    })

    it("repository.codeBlockStart は、塊を口へ渡して頭の行を返す", async () => {
      const requests: unknown[] = []
      const found = await startViewWithRpc({
        readCodeBlockStart: (request) => {
          requests.push(request)
          return Promise.resolve({ kind: "line", startLine: 12 })
        },
      })
      const request = { path: "src/cli.ts", language: "ts", source: "架空の行" }
      expect(await rpcClientOf(found, TOKEN).repository.codeBlockStart(request)).toEqual({
        kind: "line",
        startLine: 12,
      })
      expect(requests).toEqual([request])
      // 空のパスは、口へ渡す前に契約が断る。
      await expect(
        rpcClientOf(found, TOKEN).repository.codeBlockStart({ ...request, path: "" }),
      ).rejects.toThrow("Input validation failed")
      expect(requests).toHaveLength(1)
      await found.close()
    })

    it("repository.intakeRequest は、課題の ID を口へ渡して依頼の文を返す", async () => {
      const requests: unknown[] = []
      const found = await startViewWithRpc({
        readIntakeRequest: (request) => {
          requests.push(request)
          return Promise.resolve({ kind: "known", text: "架空の依頼" })
        },
      })
      expect(await rpcClientOf(found, TOKEN).repository.intakeRequest({ taskId: "X-001" })).toEqual(
        {
          kind: "known",
          text: "架空の依頼",
        },
      )
      // 空の ID は、口へ渡す前に契約が断る。
      await expect(
        rpcClientOf(found, TOKEN).repository.intakeRequest({ taskId: "" }),
      ).rejects.toThrow("Input validation failed")
      expect(requests).toEqual([{ taskId: "X-001" }])
      await found.close()
    })

    it("repository.projectName は、渡された名前を返す", async () => {
      const found = await startViewWithRpc({ projectName: () => "fictional-project" })
      expect(await rpcClientOf(found, TOKEN).repository.projectName()).toBe("fictional-project")
    })

    it("tokenUsage.summary は、日数をそのまま畳む側へ渡し、集計を返す", async () => {
      const summary = {
        trend: {
          unit: "day",
          points: [
            {
              key: "2026-09-21",
              totals: {
                inputTokens: 12,
                outputTokens: 34,
                thinkingTokens: 5,
                cacheReadInputTokens: 6,
                cacheCreationInputTokens: 7,
                costUsd: 0.5,
              },
            },
          ],
        },
        byModel: [],
        byTool: [{ name: "Bash", calls: 3, resultBytes: 800 }],
      } satisfies TokenUsageSummary
      const asked: TokenUsageDays[] = []
      const server = await startViewWithRpc({
        readTokenUsageSummary: (days) => {
          asked.push(days)
          return summary
        },
      })

      expect(await rpcClientOf(server, TOKEN).tokenUsage.summary({ days: 30 })).toEqual(summary)
      expect(asked).toEqual([30])
    })

    it("tokenUsage.summary は、選べない日数を 400 で断る（畳む側へ渡さない）", async () => {
      let asked = 0
      const server = await startViewWithRpc({
        readTokenUsageSummary: () => {
          asked += 1
          return EMPTY_TOKEN_USAGE_SUMMARY
        },
      })

      const response = await postRpc(server, "tokenUsage/summary", {
        body: JSON.stringify({ json: { days: 999 } }),
      })

      expect(response.status).toBe(400)
      expect(asked).toBe(0)
    })

    it("contextUsage.report は、内訳を返す", async () => {
      const report = readyContextUsage()
      const ready = await startViewWithRpc({ readContextUsage: () => Promise.resolve(report) })
      expect(await rpcClientOf(ready, TOKEN).contextUsage.report()).toEqual(report)
      await ready.close()
    })

    it("autoMemory.read は、内訳の自動の記憶の行の親を読む口へ渡し、記憶の写しを返す", async () => {
      const directory = "/架空/.claude/projects/-架空/memory"
      const asked: string[] = []
      const server = await startViewWithRpc({
        readContextUsage: () =>
          Promise.resolve(
            readyContextUsage({
              memoryFiles: [
                { name: `${directory}/MEMORY.md`, source: AUTO_MEMORY_SOURCE, tokens: 800 },
              ],
            }),
          ),
        readAutoMemoryDirectory: (target) => {
          asked.push(target)
          return Promise.resolve({
            kind: "read",
            indexText: "- [架空の記憶](fictional.md)",
            files: [
              {
                fileName: "fictional.md",
                text: "---\nname: 架空の記憶\ntype: user\n---\n\n架空の本文",
                updatedAtEpochMilliseconds: 1000,
              },
            ],
          })
        },
      })

      expect(await rpcClientOf(server, TOKEN).autoMemory.read()).toEqual({
        kind: "ready",
        directory,
        entries: [
          {
            fileName: "fictional.md",
            title: "架空の記憶",
            type: { kind: "known", value: "user" },
            updatedAtEpochMilliseconds: 1000,
            indexed: true,
            body: "架空の本文",
          },
        ],
      })
      expect(asked).toEqual([directory])
    })

    it("achievement.day は、見る日の選び方をそのまま読み取り側へ渡し、成果を返す", async () => {
      const achievement: DailyAchievement = {
        kind: "known",
        date: dateKey("2026-09-23"),
        today: dateKey("2026-09-24"),
        doneTasks: [{ id: "T-1", summary: "架空のタスク" }],
        graduations: [],
        milestones: [],
        diary: { kind: "none" },
      }
      const asked: AchievementDaySelection[] = []
      const server = await startViewWithRpc({
        readAchievementDay: (selection) => {
          asked.push(selection)
          return Promise.resolve({ kind: "ok", achievement })
        },
      })
      const client = rpcClientOf(server, TOKEN)

      expect(await client.achievement.day({ kind: "chosen", date: "2026-09-20" })).toEqual(
        achievement,
      )
      await client.achievement.day({ kind: "today" })

      expect(asked).toEqual([{ kind: "chosen", date: "2026-09-20" }, { kind: "today" }])
    })

    it("achievement.calendar は、暦を返す", async () => {
      const calendar: AchievementCalendar = {
        kind: "known",
        today: dateKey("2026-09-25"),
        days: [{ date: dateKey("2026-09-25"), count: 3 }],
        diaryDates: [],
      }
      const server = await startViewWithRpc({
        readAchievementCalendar: () => Promise.resolve({ kind: "ok", calendar }),
      })

      expect(await rpcClientOf(server, TOKEN).achievement.calendar()).toEqual(calendar)
    })

    it("achievement は、bd の呼び出しが一時的に失敗したときは 503 の UNAVAILABLE（部分的な数を出さない）", async () => {
      const server = await startViewWithRpc({
        readAchievementDay: () => Promise.resolve({ kind: "unavailable" }),
        readAchievementCalendar: () => Promise.resolve({ kind: "unavailable" }),
      })
      const client = rpcClientOf(server, TOKEN)

      expect(await rpcErrorOf(client.achievement.day({ kind: "today" }))).toEqual({
        code: "UNAVAILABLE",
        status: 503,
      })
      expect(await rpcErrorOf(client.achievement.calendar())).toEqual({
        code: "UNAVAILABLE",
        status: 503,
      })
    })

    it("トークンが無い・違うときは 403 で、どの手続きの口も呼ばない", async () => {
      let asked = 0
      const count = <T>(value: T): T => {
        asked += 1
        return value
      }
      const server = await startViewWithRpc({
        listRepositoryFiles: () => count(Promise.resolve({ paths: [], omittedCount: 0 })),
        readTokenUsageSummary: () => count(EMPTY_TOKEN_USAGE_SUMMARY),
        readContextUsage: () => count(Promise.resolve(UNAVAILABLE_CONTEXT_USAGE)),
        readAutoMemoryDirectory: () => count(Promise.resolve({ kind: "missing" })),
        readAchievementDay: () =>
          count(Promise.resolve({ kind: "ok", achievement: { kind: "unknown" } })),
        readAchievementCalendar: () =>
          count(Promise.resolve({ kind: "ok", calendar: { kind: "unknown" } })),
      })

      for (const token of [undefined, "ちがう"]) {
        const client = rpcClientOf(server, token)
        const forbidden = { code: "FORBIDDEN", status: 403 }
        expect(await rpcErrorOf(client.repository.listFiles())).toEqual(forbidden)
        expect(await rpcErrorOf(client.repository.projectName())).toEqual(forbidden)
        expect(await rpcErrorOf(client.tokenUsage.summary({ days: 7 }))).toEqual(forbidden)
        expect(await rpcErrorOf(client.contextUsage.report())).toEqual(forbidden)
        expect(await rpcErrorOf(client.autoMemory.read())).toEqual(forbidden)
        expect(await rpcErrorOf(client.achievement.day({ kind: "today" }))).toEqual(forbidden)
        expect(await rpcErrorOf(client.achievement.calendar())).toEqual(forbidden)
      }
      expect(asked).toBe(0)
    })

    it("Origin があるときは自分のオリジンと一致しなければ 403（無ければ通す）", async () => {
      let asked = 0
      const server = await startViewWithRpc({
        listRepositoryFiles: () => {
          asked += 1
          return Promise.resolve({ paths: [], omittedCount: 0 })
        },
      })

      const foreign = await postRpc(server, "repository/listFiles", {
        origin: "http://example.invalid",
      })
      const own = await postRpc(server, "repository/listFiles", { origin: viewOrigin(server) })
      const none = await postRpc(server, "repository/listFiles")

      expect(foreign.status).toBe(403)
      expect(own.status).toBe(200)
      expect(none.status).toBe(200)
      expect(asked).toBe(2)
    })

    it("ヘッダの番号が指す件の手続きが答え、番号を欠けば並びの先頭の件が答える", async () => {
      const { server, first, second } = await startViewWithSessions()

      expect(await rpcClientOf(server, TOKEN, second.slot).contextUsage.report()).toEqual(
        second.contextUsage,
      )
      expect(await rpcClientOf(server, TOKEN, first.slot).contextUsage.report()).toEqual(
        first.contextUsage,
      )
      expect(await rpcClientOf(server, TOKEN).contextUsage.report()).toEqual(first.contextUsage)
    })

    it("指す件の無い番号と、番号として読めないヘッダは 404", async () => {
      const { server, registry, second } = await startViewWithSessions()
      registry.remove(second.slot)

      for (const slot of [String(second.slot), "0", "いち"]) {
        const response = await postRpc(server, "contextUsage/report", {
          slot: encodeURIComponent(slot),
        })
        expect(response.status).toBe(404)
      }
    })

    it("トークンが違うときは、指す件があってもなくても 403（番号の有無を教えない）", async () => {
      const { server, registry, first, second } = await startViewWithSessions()
      registry.remove(second.slot)

      for (const slot of [first.slot, second.slot]) {
        expect(await rpcErrorOf(rpcClientOf(server, "ちがう", slot).contextUsage.report())).toEqual(
          { code: "FORBIDDEN", status: 403 },
        )
      }
    })

    it("作業ツリーの操作は、トークンが無いか別の Origin なら 403 で、口を呼ばない", async () => {
      const calls: string[] = []
      const server = await startViewWithRpc({
        createWorktree: () => {
          calls.push("create")
          return Promise.resolve({ kind: "accepted", id: 1, place: "/架空/本体-2" })
        },
        dismissWorktreeCreation: () => {
          calls.push("dismissCreation")
        },
        inspectWorktree: () => {
          calls.push("inspect")
          return Promise.resolve({ kind: "refused", reason: "架空の断り" })
        },
        removeWorktree: () => {
          calls.push("remove")
          return Promise.resolve({ kind: "removed" })
        },
      })
      const operations = [
        ["create", WORKTREE_REQUEST],
        ["dismissCreation", { place: "/架空/本体-2" }],
        ["inspect", { path: "/架空/本体-2" }],
        ["remove", removalRequestOf("/架空/本体-2")],
      ] as const
      const statuses = async (init: { readonly origin?: string; readonly token?: string }) =>
        Promise.all(
          operations.map(
            async ([name, input]) =>
              (
                await postRpc(server, `worktree/${name}`, {
                  ...init,
                  body: JSON.stringify({ json: input }),
                })
              ).status,
          ),
        )

      expect(await statuses({ token: "" })).toEqual([403, 403, 403, 403])
      expect(await statuses({ origin: "http://example.invalid" })).toEqual([403, 403, 403, 403])
      expect(calls).toEqual([])

      expect(await statuses({ origin: viewOrigin(server) })).toEqual([200, 200, 200, 200])
      expect(calls.toSorted()).toEqual(["create", "dismissCreation", "inspect", "remove"])
    })

    it("worktree.inspect と worktree.remove は、一覧に無いパスを断り、検査もしない", async () => {
      const ports: WorktreeRemovalPorts = {
        activities: createWorktreeActivities(),
        readRepositories: () => Promise.resolve([fakeWorktreeRepository()]),
        ownCheckout: "/架空/サーバ",
        inspectGit: () => Promise.reject(new Error("検査しない")),
        readSessions: () => Promise.reject(new Error("セッションを読まない")),
        closeSession: () => Promise.reject(new Error("閉じない")),
        closeTimeoutMs: 0,
        remove: () => Promise.reject(new Error("消さない")),
      }
      const server = await startViewWithRpc({
        inspectWorktree: (path) => inspectWorktree(path, ports),
        removeWorktree: (request) => removeWorktree(request, ports),
      })
      const { worktree } = rpcClientOf(server, TOKEN)
      const reason = "並べている作業ツリーでない: /架空/別"

      expect(await worktree.inspect({ path: "/架空/別" })).toEqual({ kind: "refused", reason })
      expect(await worktree.remove(removalRequestOf("/架空/別"))).toEqual({ kind: "kept", reason })
    })

    it("worktree.create は、一覧に無いリポジトリを断り、作り始めない", async () => {
      const server = await startViewWithRpc({
        createWorktree: (request) =>
          requestWorktreeCreation(request, {
            activities: createWorktreeActivities(),
            readRepositories: () => Promise.resolve([fakeWorktreeRepository()]),
            readFacts: () => Promise.reject(new Error("材料を読まない")),
            create: () => Promise.reject(new Error("作らない")),
            addSession: () => Promise.reject(new Error("セッションを加えない")),
            reportFailure: () => {},
          }),
      })

      const reply = await rpcClientOf(server, TOKEN).worktree.create({
        ...WORKTREE_REQUEST,
        repository: "/架空/別",
      })

      expect(reply).toEqual({
        kind: "refused",
        reason: "並べているリポジトリでない: /架空/別",
      })
    })

    it("知らない手続きは 404", async () => {
      const server = await startView()

      expect((await postRpc(server, "repository/unknown")).status).toBe(404)
    })

    it("本文が上限を超えた要求は手続きへ渡さずに断る", async () => {
      let asked = 0
      const server = await startViewWithRpc({
        readTokenUsageSummary: () => {
          asked += 1
          return EMPTY_TOKEN_USAGE_SUMMARY
        },
      })

      const response = await postRpc(server, "tokenUsage/summary", {
        body: JSON.stringify({ json: { days: 7, padding: "x".repeat(128 * 1024) } }),
      })

      expect(response.status).toBe(413)
      expect(asked).toBe(0)
    })

    it("応答を書き終える前に client が要求を中断すると、手続きの口へ渡した signal が止まる", async () => {
      const received = Promise.withResolvers<AbortSignal | undefined>()
      const server = await startViewWithRpc({
        readArchitectureMapView: (_selection, signal) => {
          received.resolve(signal)
          return new Promise((resolve) => {
            signal?.addEventListener("abort", () => resolve({ kind: "absent" }), { once: true })
          })
        },
      })
      const aborter = new AbortController()

      const call = rpcClientOf(server, TOKEN).architectureMap.view(
        { kind: "level", level: 1 },
        { signal: aborter.signal },
      )
      const signal = await received.promise
      const abortedBefore = signal?.aborted
      aborter.abort()

      await expect(call).rejects.toMatchObject({ name: "AbortError" })
      expect(abortedBefore).toBe(false)
      await vi.waitFor(() => expect(signal?.aborted).toBe(true))
    })
  })
})
