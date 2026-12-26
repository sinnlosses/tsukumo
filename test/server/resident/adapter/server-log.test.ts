import { closeSync, readdirSync, readFileSync, statSync, writeFileSync, writeSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { localDateEpochRange } from "../../../../src/server/adapter/local-time.ts"
import {
  openServerLog,
  pruneServerLogs,
  readServerLogTail,
} from "../../../../src/server/resident/adapter/server-log.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const home = useTempDir("server-log")

describe("openServerLog", () => {
  it("無い置き場を作り、利用者だけが読める権限のログを開く", () => {
    const dir = join(home(), "server-log")
    const log = openServerLog(dir, localDateEpochRange("2026-12-20").startEpochMilliseconds)
    writeSync(log.fd, "架空の1行\n")
    closeSync(log.fd)

    expect(readdirSync(dir).map((name) => join(dir, name))).toEqual([log.path])
    expect(readFileSync(log.path, "utf8")).toBe("架空の1行\n")
    expect(statSync(log.path).mode & 0o777).toBe(0o600)
  })
})

describe("readServerLogTail", () => {
  it("末尾の行だけを返し、読めなければ空", () => {
    const path = join(home(), "架空.log")
    writeFileSync(path, "一\n二\n三\n")

    expect(readServerLogTail(path, 2)).toEqual(["二", "三"])
    expect(readServerLogTail(join(home(), "無い.log"), 2)).toEqual([])
  })
})

describe("pruneServerLogs", () => {
  it("7日を過ぎたログだけを消し、ログでないファイルは残す", () => {
    const names = [
      "2026-12-19T235959-10.log",
      "2026-12-20T000000-11.log",
      "2026-12-27T090000-12.log",
      "memo.txt",
    ]
    for (const name of names) {
      writeFileSync(join(home(), name), "")
    }

    pruneServerLogs(home(), "2026-12-27")

    expect(readdirSync(home()).toSorted()).toEqual(names.slice(1).toSorted())
  })

  it("置き場が無ければ何もしない", () => {
    expect(() => {
      pruneServerLogs(join(home(), "無い"), "2026-12-27")
    }).not.toThrow()
  })
})
