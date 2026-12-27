// `sessionRegistry` の手続き（セッションを加える・閉じる・サーバを終える）を、本物のルータとレジストリと概況の購読ごと見る。
// 駆動は代役で、claude は起こさない。

import { describe, expect, it } from "vitest"

import { createRegistrySeal } from "../../src/server/session/core/registry-seal.ts"
import type { SessionManager } from "../../src/server/session/core/session-manager-port.ts"
import { subscribeSessionOverviews } from "../../src/server/session/core/session-overview-subscription.ts"
import { createSessionRegistryCommands } from "../../src/server/session/core/session-registry-command.ts"
import { createSessionRegistry } from "../../src/server/session/core/session-registry.ts"
import { occupySessionPlace } from "../../src/server/worktree/core/session-opening.ts"
import { createWorktreeActivities } from "../../src/server/worktree/core/worktree-activity.ts"
import { FRAME_ERROR_REASON } from "../../src/shared/frame-error-reason.ts"
import type { SessionOverviewChange } from "../../src/shared/session/session-overview.ts"
import type { SessionSlot } from "../../src/shared/session/session-slot.ts"
import type { SessionWorkplace } from "../../src/wiring/session-workplace.ts"
import { createServerClient, refusalOf } from "../fixture/command-client.ts"
import type { StubDriver } from "../fixture/session-driver.ts"
import { startManagerWithStub } from "../fixture/session-manager.ts"
import { checkedSessionSlot } from "../fixture/session-slot.ts"
import { UNUSED_TASK_INTAKE } from "../fixture/task-intake.ts"
import { fakeWorktreeRepository } from "../fixture/worktree-list.ts"

type Session = { readonly manager: SessionManager; readonly workplace: SessionWorkplace }

const STARTUP_WORKPLACE: SessionWorkplace = {
  cwd: "/架空の作業ツリー",
  inheritedEnv: { FICTIONAL: "頼んだ端末の環境" },
}

const SERVER_ENV = { FICTIONAL: "サーバを起動した環境" }

/** 作業ツリーの一覧に並ぶ、起動時の件とは別のリポジトリ。 */
const REPOSITORY = fakeWorktreeRepository({
  worktrees: [
    { path: "/架空/本体", removable: false },
    { path: "/架空/lane", lane: { task: "架空甲", state: "ACTIVE" }, removable: false },
  ],
})

/** 起動時の1件が並んだサーバ。`failing` のあいだは、加える件を起こせない。`stopping` は、終了を頼まれたか。 */
async function start() {
  const sessions = createSessionRegistry<Session>()
  const activities = createWorktreeActivities()
  const launched: { readonly workplace: SessionWorkplace; readonly stub: StubDriver }[] = []
  const failures: unknown[] = []
  const seal = createRegistrySeal()
  const server = { failing: false, stopping: false }
  const addAt = async (workplace: SessionWorkplace) => {
    const added = await sessions.add(() => {
      if (server.failing) {
        return Promise.reject(new Error("架空の起動の失敗"))
      }
      const { manager, stub } = startManagerWithStub()
      launched.push({ workplace, stub })
      return Promise.resolve({ manager, workplace })
    })
    return added.slot
  }
  await addAt(STARTUP_WORKPLACE)
  const client = createServerClient({
    subscriptionOf: () => undefined,
    subscribeOverviews: (send) => subscribeSessionOverviews({ sessions, now: () => 0 }, send),
    sessionRegistry: createSessionRegistryCommands<SessionWorkplace>({
      sessions,
      occupyWorkplace: (cwd) =>
        occupySessionPlace(cwd, {
          activities,
          isOpened: (opened) =>
            sessions.entries().some(({ entry }) => entry.workplace.cwd === opened),
          readRepositories: () => Promise.resolve([REPOSITORY]),
          workplaceAt: (listed) => ({ cwd: listed, inheritedEnv: SERVER_ENV }),
          realPathOf: (path) => Promise.resolve(path),
        }),
      addAt: (workplace) => seal.admit(() => addAt(workplace)),
      stopServer: () => {
        server.stopping = true
      },
      restartServer: () => Promise.resolve({ reason: "架空の引き継ぎの失敗" }),
      isSealed: seal.isSealed,
      reportFailure: (error) => failures.push(error),
    }),
    taskIntake: UNUSED_TASK_INTAKE,
  })
  const overviews = (await client.frame.overviews())[Symbol.asyncIterator]()
  return {
    client,
    sessions,
    activities,
    launched,
    failures,
    seal,
    server,
    nextOverview: async () => {
      const next = await overviews.next()
      return next.done === true ? "購読が終わった" : summaryOf(next.value)
    },
  }
}

/** 概況の変化を、番号と作業ツリーだけにする。 */
function summaryOf(change: SessionOverviewChange): unknown {
  return change.kind === "all"
    ? change.overviews.map(({ slot, cwd, status }) => ({ slot, cwd, status }))
    : change
}

function overviewAt(slot: number) {
  return { slot, cwd: STARTUP_WORKPLACE.cwd, status: "none" }
}

describe("sessionRegistry.add", () => {
  it("レジストリにある cwd なら、サーバの環境で新規のセッションを起こし、次の番号で概況に並べる", async () => {
    const { client, launched, nextOverview } = await start()
    expect(await nextOverview()).toEqual([overviewAt(1)])

    expect(await client.sessionRegistry.add({ cwd: STARTUP_WORKPLACE.cwd })).toBe(2)

    expect(await nextOverview()).toEqual([overviewAt(1), overviewAt(2)])
    expect(launched.map(({ workplace }) => workplace)).toEqual([
      STARTUP_WORKPLACE,
      { cwd: STARTUP_WORKPLACE.cwd, inheritedEnv: SERVER_ENV },
    ])
  })

  it("作業ツリーの一覧にある cwd なら、セッションの無い作業ツリーでも起こす", async () => {
    const { client, launched } = await start()

    expect(await client.sessionRegistry.add({ cwd: "/架空/本体" })).toBe(2)

    expect(launched.map(({ workplace }) => workplace.cwd)).toEqual([
      STARTUP_WORKPLACE.cwd,
      "/架空/本体",
    ])
  })

  it("レジストリにも一覧にも無い cwd とレーンは断り、駆動を起こさない", async () => {
    const { client, launched } = await start()

    for (const cwd of ["/別の作業ツリー", `${STARTUP_WORKPLACE.cwd}/`, "/架空/lane"]) {
      expect(await client.sessionRegistry.add({ cwd }).catch(refusalOf)).toEqual({
        ok: false,
        reason: FRAME_ERROR_REASON.sessionAddCwdUnlisted,
      })
    }

    expect(launched).toHaveLength(1)
  })

  it("起こせなければ定型文で断り、失敗を記録の口へ渡し、番号と作業ツリーの占有を空ける", async () => {
    const { client, activities, failures, server } = await start()
    const { cwd } = STARTUP_WORKPLACE

    server.failing = true
    expect(await client.sessionRegistry.add({ cwd }).catch(refusalOf)).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.sessionAddFailed,
    })
    server.failing = false

    expect(failures).toHaveLength(1)
    const releaseRemoval = activities.occupyForRemoval(cwd)
    expect(releaseRemoval).toBeDefined()
    releaseRemoval?.()
    expect(await client.sessionRegistry.add({ cwd })).toBe(2)
  })
})

describe("sessionRegistry.close", () => {
  it("駆動を閉じて概況から外し、空いた番号を次に加える件が使う", async () => {
    const { client, launched, nextOverview } = await start()
    const { cwd } = STARTUP_WORKPLACE
    await client.sessionRegistry.add({ cwd })
    await client.sessionRegistry.add({ cwd })
    expect(await nextOverview()).toEqual([overviewAt(1), overviewAt(2), overviewAt(3)])

    await client.sessionRegistry.close({ slot: checkedSessionSlot(2) })

    expect(await nextOverview()).toEqual({ kind: "removed", slot: 2 })
    expect(launched.map(({ stub }) => stub.calls.includes("close"))).toEqual([false, true, false])
    expect(await client.sessionRegistry.add({ cwd })).toBe(2)
    expect(await nextOverview()).toEqual([overviewAt(1), overviewAt(3), overviewAt(2)])
  })

  it("最後の1件も閉じられ、概況の購読は続く。0件のあいだは加えられない", async () => {
    const { client, nextOverview } = await start()
    await nextOverview()

    await client.sessionRegistry.close({ slot: checkedSessionSlot(1) })

    expect(await nextOverview()).toEqual({ kind: "removed", slot: 1 })
    expect(
      await client.sessionRegistry.add({ cwd: STARTUP_WORKPLACE.cwd }).catch(refusalOf),
    ).toEqual({ ok: false, reason: FRAME_ERROR_REASON.sessionAddCwdUnlisted })
  })

  it("知らない番号は断る", async () => {
    const { client, launched } = await start()

    expect(
      await client.sessionRegistry.close({ slot: checkedSessionSlot(2) }).catch(refusalOf),
    ).toEqual({ ok: false, reason: FRAME_ERROR_REASON.sessionSlotVacant })
    expect(launched[0]?.stub.calls).toEqual([])
  })
})

describe("sessionRegistry.dismissRestoration", () => {
  it("戻せなかった行だけを消して番号を空け、戻す途中の件と並んでいる件は断る", async () => {
    const { client, sessions } = await start()
    const slot = checkedSessionSlot(2)
    sessions.reserve([{ slot, cwd: "/架空/消えた場所", chat: false }])
    const refused = { ok: false, reason: FRAME_ERROR_REASON.sessionRestorationVacant }
    const dismiss = (target: SessionSlot) =>
      client.sessionRegistry.dismissRestoration({ slot: target }).catch(refusalOf)

    expect(await dismiss(slot)).toEqual(refused)
    expect(await dismiss(checkedSessionSlot(1))).toEqual(refused)
    sessions.giveUp(slot, "cwd-missing")
    await dismiss(slot)

    expect(sessions.holdings()).toMatchObject([{ kind: "added", slot: 1 }])
    expect(await client.sessionRegistry.add({ cwd: STARTUP_WORKPLACE.cwd })).toBe(2)
  })
})

describe("サーバを引き継ぐあいだの sessionRegistry", () => {
  it("封じているあいだは加える・閉じる・行を消す頼みを断り、解くとまた受ける", async () => {
    const { client, seal, sessions, launched, failures } = await start()
    const { cwd } = STARTUP_WORKPLACE
    const unrestored = checkedSessionSlot(2)
    sessions.reserve([{ slot: unrestored, cwd: "/架空/消えた場所", chat: false }])
    sessions.giveUp(unrestored, "cwd-missing")
    const refused = { ok: false, reason: FRAME_ERROR_REASON.serverRestarting }

    await seal.seal()
    expect(await client.sessionRegistry.add({ cwd }).catch(refusalOf)).toEqual(refused)
    expect(
      await client.sessionRegistry.close({ slot: checkedSessionSlot(1) }).catch(refusalOf),
    ).toEqual(refused)
    expect(
      await client.sessionRegistry.dismissRestoration({ slot: unrestored }).catch(refusalOf),
    ).toEqual(refused)
    expect(sessions.holdings()).toHaveLength(2)
    expect(launched).toHaveLength(1)
    expect(failures).toEqual([])

    seal.unseal()
    expect(await client.sessionRegistry.add({ cwd })).toBe(3)
  })

  it("封じるのは、始まっている追加が加わり終わってから済む", async () => {
    const { seal } = await start()
    const calls: string[] = []
    const launch = Promise.withResolvers<void>()
    const adding = seal.admit(async () => {
      await launch.promise
      calls.push("加わった")
    })
    const sealing = seal.seal().then(() => calls.push("封じた"))

    launch.resolve()
    await Promise.all([adding, sealing])

    expect(calls).toEqual(["加わった", "封じた"])
  })
})

describe("sessionRegistry.restartServer", () => {
  it("引き継げなかった理由を答える", async () => {
    const { client } = await start()

    expect(await client.sessionRegistry.restartServer()).toEqual({ reason: "架空の引き継ぎの失敗" })
  })
})

describe("sessionRegistry.stopServer", () => {
  it("サーバの終了を始めてから答え、件は自分では外さない", async () => {
    const { client, server, launched } = await start()

    await client.sessionRegistry.stopServer()

    expect(server.stopping).toBe(true)
    expect(launched[0]?.stub.calls).toEqual([])
  })
})
