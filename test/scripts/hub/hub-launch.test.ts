import { describe, expect, test } from "vitest"

import {
  type ChildStart,
  createLineMasker,
  decideChildStart,
  expiredHubLogDirs,
  formatRoomList,
  hubLogDirName,
  parseHubArguments,
  settleStarts,
} from "../../../scripts/hub/hub-launch.ts"
import { hubRoomName } from "../../../scripts/hub/hub-room-name.ts"
import type { HubChild } from "../../../scripts/hub/room-slot.ts"
import type { InstanceLocation } from "../../../src/server/view-server/adapter/instance-location-file.ts"

const FAKE_TOKEN = "0123456789abcdef".repeat(3)
const TOKEN_AFTER_T = /t=[0-9a-f]{48}(?![0-9a-f])/gu

describe("hubRoomName", () => {
  test.each([
    [7327, "空色の間"],
    [7328, "若葉の間"],
    [7338, "墨の間"],
    [7339, "7339"],
    [7326, "7326"],
    [9000, "9000"],
    [0, "0"],
  ])("ポート %i の部屋は「%s」", (port, name) => {
    expect(hubRoomName(port)).toBe(name)
  })
})

function child(index: number, pid: number): HubChild {
  return { index, pid, cwd: "/架空/作業場", logPath: `/架空/hub-log/${String(index)}.log` }
}

function location(port: number, pid: number, ppid?: number): InstanceLocation {
  return {
    pid,
    port,
    url: `http://127.0.0.1:${String(port)}/?t=架空のトークン`,
    cwd: "/架空/作業場",
    head: undefined,
    ppid,
    driver: undefined,
  }
}

function located(index: number, pid: number, port: number): ChildStart {
  return { kind: "located", child: child(index, pid), location: location(port, pid) }
}

function failed(index: number, reason: "spawn-error" | "exited" | "timeout"): ChildStart {
  return {
    kind: "failed",
    child: { index, cwd: "/架空/作業場", logPath: `/架空/hub-log/${String(index)}.log` },
    reason,
  }
}

describe("parseHubArguments", () => {
  test("N を省くと running", () => {
    expect(parseHubArguments([])).toEqual({ kind: "running" })
  })

  test.each([
    ["1", 1],
    ["20", 20],
  ])("N = %s は起こす数として受ける", (raw, count) => {
    expect(parseHubArguments([raw])).toEqual({ kind: "spawn", count })
  })

  test.each([["0"], ["21"], ["-1"], ["1.5"], ["1e1"], ["0x10"], ["abc"], ["--help"], [" 3"]])(
    "N = %j は使い方と範囲を返す",
    (raw) => {
      const parsed = parseHubArguments([raw])

      expect(parsed.kind).toBe("usage")
      expect(parsed).toMatchObject({ message: expect.stringContaining("1〜20") })
    },
  )

  test("位置引数が2つなら使い方を返す", () => {
    expect(parseHubArguments(["2", "3"]).kind).toBe("usage")
  })
})

describe("decideChildStart", () => {
  const spawned = child(1, 101)

  test("子の pid の所在が出たら located", () => {
    const live = [location(7328, 999), location(7327, 101)]

    expect(decideChildStart({ child: spawned, live, exited: false, elapsedMs: 300 })).toEqual({
      kind: "located",
      child: spawned,
      location: location(7327, 101),
    })
  })

  test("子の pid を親に持つ所在（孫が書いた所在）も located", () => {
    const grandchild = location(7328, 900, 101)

    expect(
      decideChildStart({ child: spawned, live: [grandchild], exited: false, elapsedMs: 300 }),
    ).toEqual({ kind: "located", child: spawned, location: grandchild })
  })

  test("所在が出たあとに終わった子も located のまま", () => {
    const decided = decideChildStart({
      child: spawned,
      live: [location(7327, 101)],
      exited: true,
      elapsedMs: 60_000,
    })

    expect(decided?.kind).toBe("located")
  })

  test("所在より先に子が終わったら exited", () => {
    expect(
      decideChildStart({
        child: spawned,
        live: [location(7327, 999)],
        exited: true,
        elapsedMs: 60_000,
      }),
    ).toMatchObject({ kind: "failed", reason: "exited", child: { index: 1 } })
  })

  test("60 秒で所在が出なければ timeout、その手前はまだ待つ", () => {
    const waiting = { child: spawned, live: [], exited: false }

    expect(decideChildStart({ ...waiting, elapsedMs: 59_999 })).toEqual({ kind: "waiting" })
    expect(decideChildStart({ ...waiting, elapsedMs: 60_000 })).toMatchObject({
      kind: "failed",
      reason: "timeout",
    })
  })
})

describe("settleStarts", () => {
  test("全員 located なら開く", () => {
    const starts = [located(1, 101, 7327), located(2, 102, 7328)]

    expect(settleStarts(starts)).toEqual({ kind: "open", located: starts, failed: [] })
  })

  test("一部が failed でも開き、failed の理由とログのパスを残す", () => {
    const outcome = settleStarts([located(1, 101, 7327), failed(2, "timeout")])

    expect(outcome).toMatchObject({
      kind: "open",
      located: [{ child: { index: 1 } }],
      failed: [{ reason: "timeout", child: { index: 2, logPath: "/架空/hub-log/2.log" } }],
    })
  })

  test("全員 failed なら開かない", () => {
    const starts = [failed(1, "spawn-error"), failed(2, "exited")]

    expect(settleStarts(starts)).toEqual({ kind: "abort", failed: starts })
  })
})

describe("formatRoomList", () => {
  test("番号は起こした順でなく、格子と同じ並びの位置で 1 から振る", () => {
    const outcome = settleStarts([located(1, 101, 7333), located(2, 102, 7331)])

    expect(formatRoomList(outcome, [7331, 7333])).toBe(
      [
        `1. ${hubRoomName(7331)}（ポート 7331）  ログ: /架空/hub-log/2.log\n`,
        `2. ${hubRoomName(7333)}（ポート 7333）  ログ: /架空/hub-log/1.log\n`,
      ].join(""),
    )
  })

  test("起きなかった子は番号を付けずに後ろへ並べ、起きた部屋には 1 から詰めて振る", () => {
    const outcome = settleStarts([
      located(1, 101, 7333),
      failed(2, "timeout"),
      located(3, 103, 7331),
    ])

    expect(formatRoomList(outcome, [7331, 7333])).toBe(
      [
        `1. ${hubRoomName(7331)}（ポート 7331）  ログ: /架空/hub-log/3.log\n`,
        `2. ${hubRoomName(7333)}（ポート 7333）  ログ: /架空/hub-log/1.log\n`,
        "- 待っても所在が出なかったので止めた  ログ: /架空/hub-log/2.log\n",
      ].join(""),
    )
  })

  test("1つも起きなければ、起きなかった子の行だけを起こした順に出す", () => {
    const outcome = settleStarts([failed(2, "exited"), failed(1, "spawn-error")])

    expect(formatRoomList(outcome, [])).toBe(
      [
        "- プロセスを起こせなかった  ログ: /架空/hub-log/1.log\n",
        "- 所在を書く前に終わった  ログ: /架空/hub-log/2.log\n",
      ].join(""),
    )
  })

  test("2回目の組の番号は、先に起きた部屋も並ぶ格子の番号とそろう", () => {
    const outcome = settleStarts([located(3, 103, 7330), located(4, 104, 7328)])

    expect(formatRoomList(outcome, [7327, 7328, 7329, 7330])).toBe(
      [
        `2. ${hubRoomName(7328)}（ポート 7328）  ログ: /架空/hub-log/4.log\n`,
        `4. ${hubRoomName(7330)}（ポート 7330）  ログ: /架空/hub-log/3.log\n`,
      ].join(""),
    )
  })

  test("格子の並び（リポジトリの群の順）がポートの順と違えば、番号の順に並べる", () => {
    const outcome = settleStarts([located(1, 101, 7327), located(2, 102, 7328)])

    expect(formatRoomList(outcome, [7328, 7327])).toBe(
      [
        `1. ${hubRoomName(7328)}（ポート 7328）  ログ: /架空/hub-log/2.log\n`,
        `2. ${hubRoomName(7327)}（ポート 7327）  ログ: /架空/hub-log/1.log\n`,
      ].join(""),
    )
  })

  test("格子が並べない部屋（疑似セッションなど）は番号を付けず、番号のある部屋のあとにポートの順で並べる", () => {
    const outcome = settleStarts([
      located(1, 101, 7331),
      located(2, 102, 7327),
      located(3, 103, 7329),
    ])

    expect(formatRoomList(outcome, [7329])).toBe(
      [
        `1. ${hubRoomName(7329)}（ポート 7329）  ログ: /架空/hub-log/3.log\n`,
        `- ${hubRoomName(7327)}（ポート 7327）  ログ: /架空/hub-log/2.log\n`,
        `- ${hubRoomName(7331)}（ポート 7331）  ログ: /架空/hub-log/1.log\n`,
      ].join(""),
    )
  })
})

describe("createLineMasker", () => {
  test("t= に続く 48 桁の16進だけを全部伏せ、ほかの16進の連なりは残す", () => {
    const bareToken = FAKE_TOKEN.split("").toReversed().join("")
    const shortRun = `t=${FAKE_TOKEN.slice(1)}`
    const longRun = `t=${FAKE_TOKEN}0`
    const input = [
      `tsukumo: http://127.0.0.1:7327/?t=${FAKE_TOKEN}`,
      `二つ目 http://127.0.0.1:7328/?a=1&t=${FAKE_TOKEN}&b=2 と t=${FAKE_TOKEN}.`,
      `鍵ではない ${bareToken} ${shortRun} ${longRun}`,
    ].join("\n")
    const tokenCount = [...input.matchAll(TOKEN_AFTER_T)].length
    const masker = createLineMasker()

    const masked = masker.push(input) + masker.flush()

    expect(tokenCount).toBe(3)
    expect(masked.split("t=<伏せ>").length - 1).toBe(tokenCount)
    expect([...masked.matchAll(TOKEN_AFTER_T)]).toEqual([])
    expect(masked).toContain(bareToken)
    expect(masked).toContain(shortRun)
    expect(masked).toContain(longRun)
  })

  test("チャンクの境目で割れた起動トークンも、行がそろってから伏せて返す", () => {
    const masker = createLineMasker()

    const output = [
      masker.push(`起動 http://127.0.0.1:7327/?t=${FAKE_TOKEN.slice(0, 20)}`),
      masker.push(`${FAKE_TOKEN.slice(20)}\n次の行`),
      masker.flush(),
    ]

    expect(output).toEqual(["", "起動 http://127.0.0.1:7327/?t=<伏せ>\n", "次の行"])
  })
})

describe("expiredHubLogDirs", () => {
  const now = Temporal.PlainDateTime.from("2026-12-05T12:00:00")

  test("名前の日時から 7 日を過ぎたものだけを返し、読めない名前は返さない", () => {
    const expired = hubLogDirName(now.subtract({ days: 7, hours: 1 }), 41)
    const kept = hubLogDirName(now.subtract({ days: 6, hours: 23 }), 42)
    const names = [expired, kept, "README", "2026-02-30-000000-1", "2026-11-01-000000"]

    expect(expiredHubLogDirs(names, now)).toEqual([expired])
  })

  test("名前は <YYYY-MM-DD-HHmmss>-<pid>", () => {
    expect(hubLogDirName(Temporal.PlainDateTime.from("2026-12-05T08:04:09"), 4321)).toBe(
      "2026-12-05-080409-4321",
    )
  })
})
