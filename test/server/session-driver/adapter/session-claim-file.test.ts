import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { beforeAll, describe, expect, it } from "vitest"

import {
  createSessionClaimFile,
  readOccupiedSessionIds,
  type SessionClaimPlace,
} from "../../../../src/server/session-driver/adapter/session-claim-file.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { runSubprocessOrThrow } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("session-claim")

/** 自分として扱う pid。このテストのプロセス（`process.pid`）は、ほかの生きている tsukumo の役にする。 */
let ownPid = 0

beforeAll(async () => {
  ownPid = await endedPid()
})

function place(): SessionClaimPlace {
  return { dir: join(dir(), "session-claim"), ownPid }
}

/** ほかのプロセスの占有ファイルを手で置く。 */
function putClaim(pid: number, content: unknown, name = `${String(pid)}.json`): string {
  mkdirSync(place().dir, { recursive: true })
  const path = join(place().dir, name)
  writeFileSync(path, JSON.stringify(content))
  return path
}

/** 誰も握っていない錠前のファイルを手で置く（持ち主が落ちたあとの形）。 */
function putLock(pid: number): string {
  mkdirSync(place().dir, { recursive: true })
  const path = join(place().dir, `${String(pid)}.lock`)
  writeFileSync(path, "")
  return path
}

/** 起こしてすぐ終わったプロセスの pid（もう生きていない）。 */
async function endedPid(): Promise<number> {
  return Number(
    await runSubprocessOrThrow(process.execPath, [
      "-e",
      "process.stdout.write(String(process.pid))",
    ]),
  )
}

describe("createSessionClaimFile", () => {
  it("占有ファイルを書き、空にすると消す。自分の占有ファイルは使用中に数えない", async () => {
    const failures: unknown[] = []
    const store = createSessionClaimFile({ place: place(), reportFailure: (e) => failures.push(e) })
    const path = join(place().dir, `${String(ownPid)}.json`)

    store.write([checkedSessionId("session-a")])
    expect(existsSync(path)).toBe(true)
    expect(await store.readOthers()).toEqual([])

    store.write([])
    expect(existsSync(path)).toBe(false)
    expect(failures).toEqual([])
  })

  it("書けなかった失敗は投げずに渡す", () => {
    const failures: unknown[] = []
    // 保存先の名前でファイルを置いて、ディレクトリを作れなくする。
    writeFileSync(join(dir(), "session-claim"), "")
    const store = createSessionClaimFile({ place: place(), reportFailure: (e) => failures.push(e) })

    store.write([checkedSessionId("session-a")])

    expect(failures.length).toBe(1)
  })
})

describe("readOccupiedSessionIds", () => {
  it("錠前の無い旧い形の占有ファイルは、そのプロセスが生きていれば使用中にする", async () => {
    putClaim(process.pid, { pid: process.pid, sessionIds: ["session-a"] })

    expect(await readOccupiedSessionIds(place())).toEqual(["session-a"])
  })

  it("もういないプロセスの占有ファイルは使用中にせず、占有ファイルと錠前を消す", async () => {
    const pid = await endedPid()
    const path = putClaim(pid, { pid, sessionIds: ["session-a"] })
    const lockPath = putLock(pid)

    expect(await readOccupiedSessionIds(place())).toEqual([])
    expect(existsSync(path)).toBe(false)
    expect(existsSync(lockPath)).toBe(false)
  })

  it("別の利用者のプロセス（pid 1）の占有ファイルは生きている占有として使用中にし、ファイルも消さない", async () => {
    const path = putClaim(1, { pid: 1, sessionIds: ["session-a"] })

    expect(await readOccupiedSessionIds(place())).toEqual(["session-a"])
    expect(existsSync(path)).toBe(true)
  })

  it("壊れた中身・占有ファイルの形でない名前は読まない", async () => {
    putClaim(process.pid, { pid: process.pid, sessionIds: "session-a" })
    putClaim(process.pid, { pid: process.pid, sessionIds: ["session-b"] }, "memo.json")
    writeFileSync(join(place().dir, "1.json"), "{")

    expect(await readOccupiedSessionIds(place())).toEqual([])
  })

  it("保存先が無ければ空", async () => {
    expect(await readOccupiedSessionIds(place())).toEqual([])
  })

  it("読むだけの保存先は、生きている占有を合わせて返し、もういないプロセスのファイルも消さない", async () => {
    const ended = await endedPid()
    const files = [
      putClaim(process.pid, { pid: process.pid, sessionIds: ["session-a"] }),
      putClaim(ended, { pid: ended, sessionIds: ["session-b"] }),
      putLock(ended),
    ]
    const devPlace = { dir: join(dir(), "dev-claim"), ownPid, readOnlyDir: place().dir }
    const store = createSessionClaimFile({ place: devPlace, reportFailure: () => {} })

    expect(await readOccupiedSessionIds(devPlace)).toEqual(["session-a"])
    expect(await store.readOthers()).toEqual(["session-a"])
    expect(files.every((path) => existsSync(path))).toBe(true)
  })
})

describe.runIf(process.platform === "darwin")("占有ファイルの錠前", () => {
  it("読むだけの保存先では、PID が使い回された占有ファイルを使用中にせず、消しもしない", async () => {
    const files = [
      putClaim(process.pid, { pid: process.pid, sessionIds: ["session-a"] }),
      putLock(process.pid),
    ]

    expect(
      await readOccupiedSessionIds({
        dir: join(dir(), "dev-claim"),
        ownPid,
        readOnlyDir: place().dir,
      }),
    ).toEqual([])
    expect(files.every((path) => existsSync(path))).toBe(true)
  })

  it("PID が tsukumo でないプロセスに使い回された占有ファイルは、使用中にせず、占有ファイルと錠前を消す", async () => {
    const path = putClaim(process.pid, { pid: process.pid, sessionIds: ["session-a"] })
    const lockPath = putLock(process.pid)

    expect(await readOccupiedSessionIds(place())).toEqual([])
    expect(existsSync(path)).toBe(false)
    expect(existsSync(lockPath)).toBe(false)
  })

  it("持ち主が錠前を握る占有ファイルは使用中にし、持ち主が空にすると錠前も消える", async () => {
    const failures: unknown[] = []
    const owner = createSessionClaimFile({
      place: { dir: place().dir, ownPid: process.pid },
      reportFailure: (e) => failures.push(e),
    })
    const lockPath = join(place().dir, `${String(process.pid)}.lock`)

    owner.write([checkedSessionId("session-a")])
    expect(existsSync(lockPath)).toBe(true)
    expect(await readOccupiedSessionIds(place())).toEqual(["session-a"])

    owner.write([])
    expect(await readOccupiedSessionIds(place())).toEqual([])
    expect(existsSync(lockPath)).toBe(false)
    expect(failures).toEqual([])
  })
})
