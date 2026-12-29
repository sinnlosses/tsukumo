// 端末から頼んだ件の環境の行き先を、本物のレジストリと概況の購読で見る。

import { describe, expect, it } from "vitest"

import type { SessionManager } from "../../src/server/session/core/session-manager-port.ts"
import { subscribeSessionOverviews } from "../../src/server/session/core/session-overview-subscription.ts"
import { createSessionRegistry } from "../../src/server/session/core/session-registry.ts"
import type { SessionOverviewChange } from "../../src/shared/session/session-overview.ts"
import { wireResident } from "../../src/wiring/resident.ts"
import type { SessionWorkplace } from "../../src/wiring/session-workplace.ts"
import { startManagerWithStub } from "../fixture/session-manager.ts"
import { checkedSessionSlot } from "../fixture/session-slot.ts"
import { useTempDir } from "../fixture/temp-dir.ts"

const cwd = useTempDir("resident-wiring")

type Session = { readonly manager: SessionManager; readonly workplace: SessionWorkplace }

const ENV_MARKER = "fictional-credential-7f3a"

function start() {
  const sessions = createSessionRegistry<Session>()
  const overviews: SessionOverviewChange[] = []
  subscribeSessionOverviews({ sessions, now: () => 0 }, (change) => overviews.push(change))
  const receive = wireResident({
    startup: {
      sessions,
      worktree: {
        occupyForOpening: () => Promise.resolve(() => {}),
        enlistProject: () => Promise.resolve(true),
      },
      reportFailure: (_place, error) => {
        throw error
      },
    },
    shutdown: { begin: () => {}, isStopping: () => false },
    view: {
      url: "http://127.0.0.1:4321/?t=fictional-token",
      hasConnectedPage: () => false,
    },
    isSealed: () => false,
    intakeWorkingCount: () => 2,
    addAt: async (workplace) =>
      (
        await sessions.add(() =>
          Promise.resolve({ manager: startManagerWithStub().manager, workplace }),
        )
      ).slot,
  })
  return { sessions, overviews, receive }
}

describe("wireResident", () => {
  it("survey は、処理中の受付の依頼の件数も返す", async () => {
    const { receive } = start()

    expect(await receive({ kind: "survey" })).toEqual({
      kind: "surveyed",
      census: { working: 0, awaiting: 0, intake: 2 },
    })
  })

  it("add は、保存から戻す途中の件があれば加えず、戻せなかった件しか無ければ加える", async () => {
    const { sessions, receive } = start()
    const slot = checkedSessionSlot(1)
    const add = { kind: "add", cwd: cwd(), env: { TSUKUMO_HOST: "none" } } as const
    sessions.reserve([{ slot, cwd: cwd(), chat: false }])

    expect(await receive(add)).toEqual({
      kind: "kept",
      url: "http://127.0.0.1:4321/?t=fictional-token",
      view: { kind: "skipped" },
    })
    expect(sessions.entries()).toEqual([])

    sessions.giveUp(slot, "record-missing")
    expect(await receive(add)).toMatchObject({ kind: "added", slot: 2 })
  })

  it.each([
    ["TSUKUMO_HOST", "none"],
    ["TSUKUMO_OPEN_VIEW", "0"],
  ])(
    "add の環境はその件の作業場所にだけ届き、答えと概況に出ない（%s=%s なら前に出さない）",
    async (name, value) => {
      const { sessions, overviews, receive } = start()
      const env = { [name]: value, FICTIONAL_CREDENTIAL: ENV_MARKER }

      const answer = await receive({ kind: "add", cwd: cwd(), env })

      expect(answer).toEqual({
        kind: "added",
        slot: 1,
        url: "http://127.0.0.1:4321/?t=fictional-token&session=1",
        view: { kind: "skipped" },
      })
      expect(sessions.entries().map(({ entry }) => entry.workplace)).toEqual([
        { cwd: cwd(), inheritedEnv: env },
      ])
      expect(overviews.map(({ kind }) => kind)).toEqual(["all", "all", "selected"])
      expect(JSON.stringify([answer, overviews])).not.toContain(ENV_MARKER)
    },
  )
})
