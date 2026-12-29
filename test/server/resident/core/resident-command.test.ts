import { describe, expect, it } from "vitest"

import {
  createResidentReceiver,
  type ResidentCommandPorts,
} from "../../../../src/server/resident/core/resident-command.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

const SLOT = checkedSessionSlot(3)
const ADD = { kind: "add", cwd: "/架空の作業ツリー", env: { FICTIONAL: "架空の環境" } } as const
const PRESENTED = { url: "http://127.0.0.1:4321/", view: { kind: "presented" } } as const

function receiver(overrides: Partial<ResidentCommandPorts> = {}) {
  const calls: string[] = []
  const failures: unknown[] = []
  const receive = createResidentReceiver({
    isExistingDirectory: () => Promise.resolve(true),
    occupyForOpening: (cwd) => {
      calls.push(`occupy ${cwd}`)
      return Promise.resolve(() => {
        calls.push("release")
      })
    },
    addSession: ({ cwd, env }) => {
      calls.push(`add ${cwd} ${JSON.stringify(env)}`)
      return Promise.resolve(SLOT)
    },
    selectSlot: (slot) => {
      calls.push(`select ${String(slot)}`)
    },
    hasSession: () => false,
    enlistProject: (cwd) => {
      calls.push(`enlist ${cwd}`)
      return Promise.resolve(true)
    },
    present: (env, slot) => {
      calls.push(`present ${slot === undefined ? "番号なし" : String(slot)} ${JSON.stringify(env)}`)
      return Promise.resolve(PRESENTED)
    },
    census: () => ({ working: 2, awaiting: 1, intake: 0 }),
    isStopping: () => false,
    isSealed: () => false,
    stop: () => {
      calls.push("stop")
    },
    reportFailure: (error) => {
      failures.push(error)
    },
    ...overrides,
  })
  return { receive, calls, failures }
}

describe("createResidentReceiver", () => {
  it("add は、場所を占有して加え、選ばせ、頼んだ端末の環境で前に出してから答える", async () => {
    const { receive, calls } = receiver()

    expect(await receive(ADD)).toEqual({ kind: "added", slot: SLOT, ...PRESENTED })

    const env = JSON.stringify(ADD.env)
    expect(calls).toEqual([
      `occupy ${ADD.cwd}`,
      `add ${ADD.cwd} ${env}`,
      "select 3",
      `present 3 ${env}`,
      "release",
    ])
  })

  it("add は、セッションがあれば、加えも選ばせもせずに、プロジェクトを一覧に加えて前に出す", async () => {
    const { receive, calls } = receiver({ hasSession: () => true })

    expect(await receive(ADD)).toEqual({ kind: "kept", ...PRESENTED })

    expect(calls).toEqual([`enlist ${ADD.cwd}`, `present 番号なし ${JSON.stringify(ADD.env)}`])
  })

  it("add は、セッションがあっても、プロジェクトを引けない場所なら加える", async () => {
    const { receive } = receiver({
      hasSession: () => true,
      enlistProject: () => Promise.resolve(false),
    })

    expect(await receive(ADD)).toEqual({ kind: "added", slot: SLOT, ...PRESENTED })
  })

  it.each([
    { port: "isStopping", isEnlisted: true },
    { port: "isStopping", isEnlisted: false },
    { port: "isSealed", isEnlisted: true },
    { port: "isSealed", isEnlisted: false },
  ] as const)(
    "add は、プロジェクトを引くあいだに $port が真になれば、引けたか（$isEnlisted）によらず、終わる途中だと答えるだけにする",
    async ({ port, isEnlisted }) => {
      const server = { closing: false }
      const { receive, calls } = receiver({
        hasSession: () => true,
        [port]: () => server.closing,
        enlistProject: () => {
          server.closing = true
          return Promise.resolve(isEnlisted)
        },
      })

      expect(await receive(ADD)).toEqual({ kind: "stopping" })
      expect(calls).toEqual([])
    },
  )

  it("同時に届いた add は順に受け、先の1件が加わってから、次の1件のセッションの有無を見る", async () => {
    const sessions: string[] = []
    const { receive } = receiver({
      hasSession: () => sessions.length > 0,
      addSession: async ({ cwd }) => {
        await Promise.resolve()
        sessions.push(cwd)
        return SLOT
      },
    })

    const answers = await Promise.all([receive(ADD), receive(ADD)])

    expect(answers.map(({ kind }) => kind)).toEqual(["added", "kept"])
    expect(sessions).toEqual([ADD.cwd])
  })

  it.each([
    {
      name: "実在しないディレクトリ",
      overrides: { isExistingDirectory: () => Promise.resolve(false) },
      reason: "作業ディレクトリが無い（実在するディレクトリの絶対パスだけを受ける）",
    },
    {
      name: "消している途中の作業ツリー",
      overrides: { occupyForOpening: () => Promise.resolve(undefined) },
      reason: "作業ツリーを作っているか消している最中は、セッションを加えられない",
    },
  ])("add は、$name なら加えずに断る", async ({ overrides, reason }) => {
    const { receive, calls } = receiver(overrides)

    expect(await receive(ADD)).toEqual({ kind: "refused", reason })
    expect(calls).toEqual([])
  })

  it("add は、起こせなければ定型文で断って失敗を記録の口へ渡し、占有を放す", async () => {
    const failure = new Error("架空の起動の失敗")
    const { receive, calls, failures } = receiver({ addSession: () => Promise.reject(failure) })

    expect(await receive(ADD)).toEqual({
      kind: "refused",
      reason: "セッションを起こせなかった",
    })

    expect(failures).toEqual([failure])
    expect(calls).toEqual([`occupy ${ADD.cwd}`, "release"])
  })

  it("add は、サーバが終わりかけていれば加えずに、起こすあいだに終わり始めれば選ばせずに、終わる途中だと答える", async () => {
    const stopping = receiver({ isStopping: () => true })
    expect(await stopping.receive(ADD)).toEqual({ kind: "stopping" })
    expect(stopping.calls).toEqual([])

    const server = { stopping: false }
    const overtaken = receiver({
      isStopping: () => server.stopping,
      addSession: () => {
        server.stopping = true
        return Promise.resolve(SLOT)
      },
    })
    expect(await overtaken.receive(ADD)).toEqual({ kind: "stopping" })
    expect(overtaken.calls).toEqual([`occupy ${ADD.cwd}`, "release"])
  })

  it("add は、レジストリが封じられていれば加えずに、起こす直前に封じられれば失敗として記録せずに、終わる途中だと答える", async () => {
    const sealed = receiver({ isSealed: () => true })
    expect(await sealed.receive(ADD)).toEqual({ kind: "stopping" })
    expect(sealed.calls).toEqual([])

    const registry = { sealed: false }
    const overtaken = receiver({
      isSealed: () => registry.sealed,
      addSession: () => {
        registry.sealed = true
        return Promise.reject(new Error("封じている"))
      },
    })
    expect(await overtaken.receive(ADD)).toEqual({ kind: "stopping" })
    expect(overtaken.failures).toEqual([])
  })

  it("survey は件数を返し、stop は終了を始めて答える", async () => {
    const { receive, calls } = receiver()

    expect(await receive({ kind: "survey" })).toEqual({
      kind: "surveyed",
      census: { working: 2, awaiting: 1, intake: 0 },
    })
    expect(calls).toEqual([])

    expect(await receive({ kind: "stop" })).toEqual({ kind: "stopping" })
    expect(calls).toEqual(["stop"])
  })
})
