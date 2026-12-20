// 並べる部屋と持ち主の選び方と、ハブが起こした子の今の移り方を、組み合わせの表で検証する。所在のファイル・プロセスには触らない。

import { describe, expect, expectTypeOf, test } from "vitest"

import {
  type HubChild,
  type HubChildEvent,
  type HubChildState,
  hubChildrenOf,
  isChildLocation,
  listedLocations,
  nextChildState,
  type RoomOwner,
} from "../../../scripts/hub/room-slot.ts"
import type { InstanceLocation } from "../../../src/server/view-server/adapter/instance-location-file.ts"

const RUNNING_CHILD = child(1, 101)
const STARTING_PID = 202

function child(index: number, pid: number): HubChild {
  return { index, pid, cwd: "/架空/作業場", logPath: `/架空/hub-log/${String(index)}.log` }
}

function location(
  port: number,
  ids: { readonly pid: number; readonly ppid?: number },
  driver?: InstanceLocation["driver"],
): InstanceLocation {
  return {
    pid: ids.pid,
    port,
    url: `http://127.0.0.1:${String(port)}/?t=架空のトークン`,
    cwd: "/架空/作業場",
    head: undefined,
    ppid: ids.ppid,
    driver,
  }
}

describe("listedLocations", () => {
  test.each([
    ["A: pid が動いている子", location(7327, { pid: 101 }, "sdk"), [RUNNING_CHILD], "spawned"],
    [
      "B: ppid が動いている子（孫）",
      location(7327, { pid: 900, ppid: 101 }, "sdk"),
      [RUNNING_CHILD],
      "spawned",
    ],
    [
      "C: pid が動いている子の疑似セッション",
      location(7327, { pid: 101 }, "fake"),
      [RUNNING_CHILD],
      "spawned",
    ],
    ["D: 子と無関係", location(7327, { pid: 500 }, "sdk"), [RUNNING_CHILD], "external"],
    [
      "E: 子と無関係でドライバを欠く古い所在",
      location(7327, { pid: 500 }),
      [RUNNING_CHILD],
      "external",
    ],
    [
      "F: 子と無関係の疑似セッション",
      location(7327, { pid: 500 }, "fake"),
      [RUNNING_CHILD],
      "none",
    ],
    ["G: pid が起動中の子", location(7327, { pid: STARTING_PID }, "sdk"), [RUNNING_CHILD], "none"],
    ["H: 子が1つも無い", location(7327, { pid: 500 }, "sdk"), [], "external"],
    [
      "I: ppid が起動中の子（孫）",
      location(7327, { pid: 900, ppid: STARTING_PID }, "sdk"),
      [RUNNING_CHILD],
      "none",
    ],
  ] as const)("%s は %s", (_name, live, children, expected) => {
    const listed = listedLocations([live], { startingPids: [STARTING_PID], children })

    expect(listed.map(({ owner }) => owner.kind)).toEqual(expected === "none" ? [] : [expected])
  })

  test("spawned の持ち主は、所在を書いた子（孫ならその親の子）を持つ", () => {
    const other = child(2, 102)

    const listed = listedLocations([location(7328, { pid: 900, ppid: 102 })], {
      startingPids: [],
      children: [RUNNING_CHILD, other],
    })

    expect(listed).toEqual([
      {
        location: location(7328, { pid: 900, ppid: 102 }),
        owner: { kind: "spawned", child: other },
      },
    ])
  })

  test("並びはポートの昇順", () => {
    const live = [
      location(7329, { pid: 500 }),
      location(7327, { pid: 101 }),
      location(7328, { pid: 600 }),
    ]

    const listed = listedLocations(live, { startingPids: [], children: [RUNNING_CHILD] })

    expect(listed.map(({ location: { port } }) => port)).toEqual([7327, 7328, 7329])
  })

  test("外の部屋の持ち主は止める相手を型で持たない", () => {
    expectTypeOf<Extract<RoomOwner, { readonly kind: "external" }>>().not.toHaveProperty("child")
  })
})

describe("isChildLocation", () => {
  test.each([
    ["pid が一致", { pid: 101 }, true],
    ["ppid が一致", { pid: 900, ppid: 101 }, true],
    ["どちらも一致しない", { pid: 900, ppid: 1 }, false],
  ] as const)("%s なら %s", (_name, ids, expected) => {
    expect(isChildLocation(location(7327, ids), 101)).toBe(expected)
  })
})

describe("nextChildState", () => {
  const place = { index: 1, cwd: "/架空/作業場", logPath: "/架空/hub-log/1.log" }
  const starting = { kind: "starting", ...place, pid: 101 } satisfies HubChildState
  const startingWithoutPid = { kind: "starting", ...place } satisfies HubChildState
  const running = { kind: "running", child: RUNNING_CHILD } satisfies HubChildState
  const stopping = { kind: "stopping", child: RUNNING_CHILD } satisfies HubChildState
  const failed = { kind: "failed", ...place, reason: "timeout" } satisfies HubChildState

  test.each<[string, HubChildState, HubChildEvent, HubChildState | undefined]>([
    ["起動中に所在が出たら動いている", starting, { kind: "located" }, running],
    [
      "起動中に起動の失敗があればその種類の失敗",
      starting,
      { kind: "start-failed", reason: "exited" },
      { kind: "failed", ...place, reason: "exited" },
    ],
    ["pid のある起動中を止めると止めている", starting, { kind: "stop" }, stopping],
    ["pid の無い起動中を止めると消える", startingWithoutPid, { kind: "stop" }, undefined],
    [
      "動いている子が終わったら ended の失敗",
      running,
      { kind: "exited" },
      { kind: "failed", ...place, reason: "ended" },
    ],
    ["動いている子を止めると止めている", running, { kind: "stop" }, stopping],
    ["止めている子が終わったら消える", stopping, { kind: "exited" }, undefined],
    ["失敗の行を止めると消える", failed, { kind: "stop" }, undefined],
  ])("%s", (_name, state, event, expected) => {
    expect(nextChildState(state, event)).toEqual(expected)
  })

  test.each<[string, HubChildState, HubChildEvent]>([
    ["起動中に子が終わっても、決着は所在の読み直しが付ける", starting, { kind: "exited" }],
    ["pid の無い起動中に所在が出ても変えない", startingWithoutPid, { kind: "located" }],
    ["止めている子に所在が出ても変えない", stopping, { kind: "located" }],
    ["止めている子をもう一度止めても変えない", stopping, { kind: "stop" }],
    ["失敗の行の子が終わっても変えない（時間切れで止めた子）", failed, { kind: "exited" }],
    [
      "動いている子に起動の失敗が来ても変えない",
      running,
      { kind: "start-failed", reason: "timeout" },
    ],
  ])("表にない組は今を変えない: %s", (_name, state, event) => {
    expect(nextChildState(state, event)).toBe(state)
  })

  describe("準備中（作業ツリーを作る・依存を入れる）", () => {
    const repositoryCwd = "/架空/本体"
    const preparing = {
      kind: "preparing",
      ...place,
      step: "worktree",
      repositoryCwd,
    } satisfies HubChildState

    test("段 worktree → setup → 子を起こして起動中 → 所在が出て動いている子", () => {
      const events: readonly HubChildEvent[] = [
        { kind: "stepped", step: "setup" },
        { kind: "spawned", pid: 101 },
        { kind: "located" },
      ]

      const seen = events.reduce<readonly (HubChildState | undefined)[]>(
        (states, event) => {
          const last = states.at(-1)
          return [...states, last === undefined ? undefined : nextChildState(last, event)]
        },
        [preparing],
      )

      expect(seen).toEqual([preparing, { ...preparing, step: "setup" }, starting, running])
    })

    test.each<[string, HubChildEvent, HubChildState | undefined]>([
      ["子を起こせず pid が無くても起動中", { kind: "spawned" }, startingWithoutPid],
      [
        "準備の失敗は段の理由と message と repositoryCwd を持つ失敗",
        { kind: "prepare-failed", reason: "worktree", message: "fatal: 架空の理由" },
        {
          kind: "failed",
          ...place,
          reason: "worktree",
          message: "fatal: 架空の理由",
          repositoryCwd,
        },
      ],
      ["準備中を止めると消える", { kind: "stop" }, undefined],
    ])("%s", (_name, event, expected) => {
      expect(nextChildState(preparing, event)).toEqual(expected)
    })

    test.each<[string, HubChildState, HubChildEvent]>([
      ["準備中に所在が出ても変えない", preparing, { kind: "located" }],
      ["準備中に子の終わりが来ても変えない", preparing, { kind: "exited" }],
      ["同じ段へ進めても変えない", preparing, { kind: "stepped", step: "worktree" }],
      ["起動中に段の出来事が来ても変えない", starting, { kind: "stepped", step: "setup" }],
      ["起動中に子を起こした出来事が来ても変えない", starting, { kind: "spawned", pid: 303 }],
      [
        "起動中に準備の失敗が来ても変えない",
        starting,
        { kind: "prepare-failed", reason: "setup", message: "架空の理由" },
      ],
    ])("表にない組は今を変えない: %s", (_name, state, event) => {
      expect(nextChildState(state, event)).toBe(state)
    })
  })
})

describe("hubChildrenOf", () => {
  test("起動中の pid と、動いている・止めている子を取り出し、失敗と準備中と pid の無い起動中は数えない", () => {
    const other = child(2, 102)
    const states: readonly HubChildState[] = [
      { kind: "starting", index: 3, cwd: "/架空/a", logPath: "/架空/3.log", pid: STARTING_PID },
      { kind: "starting", index: 4, cwd: "/架空/a", logPath: "/架空/4.log" },
      {
        kind: "preparing",
        index: 6,
        cwd: "/架空/a-2",
        logPath: "/架空/6.log",
        step: "setup",
        repositoryCwd: "/架空/a",
      },
      { kind: "running", child: RUNNING_CHILD },
      { kind: "stopping", child: other },
      { kind: "failed", index: 5, cwd: "/架空/a", logPath: "/架空/5.log", reason: "ended" },
    ]

    expect(hubChildrenOf(states)).toEqual({
      startingPids: [STARTING_PID],
      children: [RUNNING_CHILD, other],
    })
  })
})
