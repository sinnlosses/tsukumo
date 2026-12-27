import { mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readSavedSessions,
  writeSavedSessions,
} from "../../../../src/server/session/adapter/session-registry-file.ts"
import type { SavedSession } from "../../../../src/server/session/core/saved-session.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("session-registry")

describe("readSavedSessions", () => {
  it("書いた行を、並びも欄も同じまま読む", () => {
    const path = join(dir(), "session-registry.json")
    const rows: readonly SavedSession[] = [
      {
        slot: checkedSessionSlot(3),
        cwd: "/架空/A",
        pack: characterPackName("kagami"),
        chat: true,
        sessionId: checkedSessionId("s-3"),
      },
      { slot: checkedSessionSlot(1), cwd: "/架空/B", chat: false },
    ]

    writeSavedSessions(rows, () => {}, path)

    expect(readSavedSessions(path)).toEqual(rows)
  })

  it("知らない欄と版は無視し、欠けた欄・読めない欄は無いものとし、番号か cwd の読めない行と同じ番号の2行目は飛ばす", () => {
    const path = join(dir(), "session-registry.json")
    const sessions = [
      { slot: 2, cwd: "/架空/A" },
      { slot: 1, cwd: "/架空/B", chat: "はい", pack: 7, sessionId: 7, future: "知らない欄" },
      { slot: 0, cwd: "/架空/C", chat: false },
      { slot: 4, chat: false },
      "壊れた行",
      { slot: 2, cwd: "/架空/D", chat: true },
    ]
    writeFileSync(path, JSON.stringify({ version: 99, sessions, future: true }))

    expect(readSavedSessions(path)).toEqual([
      { slot: 2, cwd: "/架空/A", chat: false },
      { slot: 1, cwd: "/架空/B", chat: false },
    ])
  })

  it.each(["{ 途中で切れた", "[]", '{"sessions":{}}'])("壊れたファイル %s は空と読む", (body) => {
    const path = join(dir(), "session-registry.json")
    writeFileSync(path, body)

    expect(readSavedSessions(path)).toEqual([])
  })

  it("ファイルが無ければ空と読む", () => {
    expect(readSavedSessions(join(dir(), "missing.json"))).toEqual([])
  })
})

describe("writeSavedSessions", () => {
  it("持ち主だけが読める 0600 で書く", () => {
    const path = join(dir(), "session-registry.json")

    writeSavedSessions([], () => {}, path)

    expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it("書けない失敗は投げずに知らせる", () => {
    const path = join(dir(), "occupied")
    mkdirSync(join(path, "child"), { recursive: true })
    const failures: unknown[] = []

    writeSavedSessions([], (error) => failures.push(error), path)

    expect(failures).toHaveLength(1)
  })
})
