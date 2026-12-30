import { afterEach, describe, expect, it } from "vitest"

import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"
import { requestWorktreeCreation } from "../../../../src/server/worktree/core/worktree-creation-run.ts"
import {
  inspectWorktree,
  removeWorktree,
  type WorktreeRemovalPorts,
} from "../../../../src/server/worktree/core/worktree-removal-run.ts"
import type { RemoveWorktreeRequest } from "../../../../src/shared/worktree/worktree-removal.ts"
import {
  closeRunningView,
  postRpc,
  rpcClientOf,
  startViewWithRpc,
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

describe("startViewServer", () => {
  describe("/rpc（読み取りの手続き）", () => {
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
  })
})
