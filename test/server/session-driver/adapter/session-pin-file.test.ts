import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createSessionPinFile } from "../../../../src/server/session-driver/adapter/session-pin-file.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("session-pin")

const SESSION = checkedSessionId("00000000-0000-4000-8000-0000000000aa")
const OTHER_SESSION = checkedSessionId("00000000-0000-4000-8000-0000000000bb")

function pinDir(): string {
  return join(dir(), "session-pin")
}

describe("createSessionPinFile", () => {
  it("挿したピンは1件1ファイルに挿した時刻だけで残り、別に作った保存先の口からも読める", () => {
    const failures: unknown[] = []
    createSessionPinFile((error) => failures.push(error), pinDir()).add(SESSION, 1_000)

    expect(readdirSync(pinDir())).toEqual([`${SESSION}.json`])
    expect(JSON.parse(readFileSync(join(pinDir(), `${SESSION}.json`), "utf8"))).toEqual({
      pinnedAt: 1_000,
    })
    expect(createSessionPinFile(() => {}, pinDir()).readAll()).toEqual(new Map([[SESSION, 1_000]]))
    expect(failures).toEqual([])
  })

  it("すでに挿してあるピンを挿し直しても、挿した時刻は変わらない", () => {
    const store = createSessionPinFile(() => {}, pinDir())

    store.add(SESSION, 1_000)
    store.add(SESSION, 2_000)

    expect(store.readAll()).toEqual(new Map([[SESSION, 1_000]]))
  })

  it("外したピンだけが消え、無いピンを外しても失敗しない", () => {
    const failures: unknown[] = []
    const store = createSessionPinFile((error) => failures.push(error), pinDir())
    store.add(SESSION, 1_000)
    store.add(OTHER_SESSION, 2_000)

    store.remove(SESSION)
    store.remove(SESSION)

    expect(store.readAll()).toEqual(new Map([[OTHER_SESSION, 2_000]]))
    expect(failures).toEqual([])
  })

  it("壊れたファイル・時刻の無いファイル・名前がセッションのIDでないファイルは読み飛ばす", () => {
    mkdirSync(pinDir(), { recursive: true })
    writeFileSync(join(pinDir(), `${SESSION}.json`), JSON.stringify({ pinnedAt: 1_000 }))
    writeFileSync(join(pinDir(), `${OTHER_SESSION}.json`), "{壊れた")
    writeFileSync(join(pinDir(), "00000000-0000-4000-8000-0000000000cc.json"), "{}")
    writeFileSync(join(pinDir(), "Not A Session.json"), JSON.stringify({ pinnedAt: 2_000 }))
    writeFileSync(join(pinDir(), "memo.txt"), "架空のメモ")

    expect(createSessionPinFile(() => {}, pinDir()).readAll()).toEqual(new Map([[SESSION, 1_000]]))
  })

  it("保存先がまだ無いときは、ピンが無い", () => {
    expect(createSessionPinFile(() => {}, pinDir()).readAll()).toEqual(new Map())
  })

  it("書けなかったときは投げずに失敗を渡す", () => {
    // 保存先のディレクトリの場所にファイルがあると、ディレクトリを作れない。
    writeFileSync(pinDir(), "架空のファイル")
    const failures: unknown[] = []

    createSessionPinFile((error) => failures.push(error), pinDir()).add(SESSION, 1_000)

    expect(failures).toHaveLength(1)
  })
})
