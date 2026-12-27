import { describe, expect, it } from "vitest"

import { registrationTwOf } from "../../../../src/server/task-intake/core/task-intake-registration.ts"
import {
  createWorkplaceRefresh,
  type SessionPlace,
} from "../../../../src/server/task-intake/core/task-intake-workplace.ts"
import type { TaskIntakeWorkplace } from "../../../../src/shared/task-intake/task-intake.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

const FIRST = checkedSessionSlot(1)
const SECOND = checkedSessionSlot(2)
const NOWHERE = checkedSessionSlot(3)

const CONFIG = JSON.stringify({
  config: {},
  keys: [{ key: "tracker", value: "github", source: "file" }],
  repos: [{ name: "架空の別リポジトリ" }],
})

function start(config?: string) {
  const places: SessionPlace[] = [
    { slot: FIRST, cwd: "/架空/本体/作業1" },
    { slot: SECOND, cwd: "/架空/本体/作業2" },
    { slot: NOWHERE, cwd: "/架空/外" },
  ]
  const applied: (readonly TaskIntakeWorkplace[])[] = []
  const refresh = createWorkplaceRefresh({
    sessions: () => places,
    homeOf: (cwd) => Promise.resolve(cwd.startsWith("/架空/本体/") ? "/架空/本体" : undefined),
    readConfig: () => Promise.resolve(config),
    apply: (workplaces) => applied.push(workplaces),
  })
  return { places, applied, refresh }
}

describe("受付の作業先の候補", () => {
  it("home ごとに1つと、登録簿の別リポジトリを並べる", async () => {
    const { applied, refresh } = start(CONFIG)

    await refresh()

    const shared = { home: "/架空/本体", homeName: "本体", publishesToIssue: true }
    expect(applied).toEqual([
      [
        { ...shared, slots: [FIRST, SECOND] },
        { ...shared, workRepo: "架空の別リポジトリ", slots: [] },
      ],
    ])
  })

  it("設定が読めなければ home の候補だけで、Issue には掲載しない扱いにする", async () => {
    const { applied, refresh } = start()

    await refresh()

    expect(applied).toEqual([
      [
        {
          home: "/架空/本体",
          homeName: "本体",
          publishesToIssue: false,
          slots: [FIRST, SECOND],
        },
      ],
    ])
  })

  it("引き直しが重なったら、後に始めた結果だけを渡す", async () => {
    const { places, applied, refresh } = start(CONFIG)

    const stale = refresh()
    places.splice(0)
    await Promise.all([stale, refresh()])

    expect(applied).toEqual([[]])
  })
})

describe("registrationTwOf", () => {
  it("疑似セッションは、差し替えた tw があるときだけ打つ", () => {
    const workflowTw = "/架空/tw"

    expect(registrationTwOf({ fakeSession: true, workflowTw })).toBeUndefined()
    expect(registrationTwOf({ fakeSession: true, twCommand: workflowTw, workflowTw })).toBe(
      workflowTw,
    )
    expect(registrationTwOf({ fakeSession: false, workflowTw })).toBe(workflowTw)
  })
})
