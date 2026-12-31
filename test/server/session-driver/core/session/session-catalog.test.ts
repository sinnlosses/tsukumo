import { describe, expect, it } from "vitest"

import { createSessionCatalog } from "../../../../../src/server/session-driver/core/session/session-catalog.ts"
import {
  catalogOf,
  CHAT_TAG,
  choiceOf,
  CWD,
  listChoicesOf,
  scriptedRead,
  SECOND_TAG,
  sessionInfo,
  sessionRecord,
  TAG,
} from "../../../../fixture/session-catalog-record.ts"
import { pinlessCatalogPorts } from "../../../../fixture/session-catalog.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

describe("createSessionCatalog", () => {
  it("作ったときに1回だけ読み、切り替え先の一覧を何度引いても読み直さない", async () => {
    const reads = scriptedRead([
      () =>
        Promise.resolve([sessionInfo("s-work", 200, TAG), sessionInfo("s-chat", 100, CHAT_TAG)]),
    ])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual(["s-work"])
    expect((await catalog.listChoices(CHAT_TAG)).map((choice) => choice.sessionId)).toEqual([
      "s-chat",
    ])
    expect(reads.count()).toBe(1)
  })

  it("SDK の題が見えない字と空白だけのセッションは、見出しを持たない", async () => {
    const reads = scriptedRead([
      () =>
        Promise.resolve([
          sessionRecord({
            sessionId: "s-blank",
            lastModified: 200,
            summary: "\u{200B}\u{200B}\u{3000}",
            tag: TAG,
          }),
        ]),
    ])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect((await catalog.listChoices(TAG))[0]?.heading).toBeUndefined()
  })

  it("印を付けたセッションは、読み直す前から切り替え先の一覧に並ぶ", async () => {
    const reads = scriptedRead([() => Promise.resolve([sessionInfo("s-old", 200, TAG)])])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })
    await catalog.listChoices(TAG)

    await catalog.noteMarked(checkedSessionId("s-new"), TAG)

    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual([
      "s-new",
      "s-old",
    ])
    expect(reads.count()).toBe(1)
  })

  it("読み直すと見出しや新しいセッションが入れ替わり、読み直しの間に付けた印も残る", async () => {
    const second = Promise.withResolvers<unknown>()
    const reads = scriptedRead([
      () => Promise.resolve([sessionInfo("s-old", 200, TAG)]),
      () => second.promise,
    ])
    let now = 1_000
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => now,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })
    await catalog.listChoices(TAG)

    const refreshing = catalog.refresh()
    now = 2_000
    await catalog.noteMarked(checkedSessionId("s-marked"), TAG)
    // 読み直した一覧には、読み始めたあとに付いた印がまだ入っていない。
    second.resolve([sessionInfo("s-old", 200, TAG), sessionInfo("s-outside", 300, TAG)])
    await refreshing

    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual([
      "s-marked",
      "s-outside",
      "s-old",
    ])
  })

  it("同じセッションに何度も印を付け直しても、最新の印（時刻と印）が一覧に出る", async () => {
    const reads = scriptedRead([
      () => Promise.resolve([sessionInfo("s-a", 100, TAG), sessionInfo("s-b", 200, TAG)]),
    ])
    let now = 1_000
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => now,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    await catalog.noteMarked(checkedSessionId("s-a"), TAG)
    now = 2_000
    await catalog.noteMarked(checkedSessionId("s-a"), SECOND_TAG)
    now = 3_000
    await catalog.noteMarked(checkedSessionId("s-b"), TAG)
    now = 4_000
    await catalog.noteMarked(checkedSessionId("s-a"), TAG)

    expect(await catalog.listChoices(TAG)).toEqual([
      expect.objectContaining({ sessionId: "s-a", lastModified: 4_000 }),
      expect.objectContaining({ sessionId: "s-b", lastModified: 3_000 }),
    ])
  })

  it("読めない印を付けても、先に付けた印も一覧も変わらない", async () => {
    const reads = scriptedRead([() => Promise.resolve([sessionInfo("s-a", 100, TAG)])])
    let now = 1_000
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => now,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    await catalog.noteMarked(checkedSessionId("s-a"), TAG)
    now = 2_000
    await catalog.noteMarked(checkedSessionId("s-a"), "架空の読めない印")
    await catalog.noteMarked(checkedSessionId("s-new"), "架空の読めない印")

    expect(await catalog.listChoices(TAG)).toEqual([
      expect.objectContaining({ sessionId: "s-a", lastModified: 1_000 }),
    ])
  })

  it("読み直した一覧に載った印は捨て、載っていない印は読み直したあとも残る", async () => {
    const reads = scriptedRead([
      () => Promise.resolve([]),
      () => Promise.resolve([sessionInfo("s-listed", 1_500, TAG), sessionInfo("s-late", 500, TAG)]),
      () => Promise.resolve([sessionInfo("s-listed", 100, TAG), sessionInfo("s-late", 500, TAG)]),
    ])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    await catalog.noteMarked(checkedSessionId("s-listed"), TAG)
    await catalog.noteMarked(checkedSessionId("s-late"), TAG)
    await catalog.refresh()
    // 載った印は捨てたので、次に一覧が古い値を返しても付け直されない。
    await catalog.refresh()

    expect(await catalog.listChoices(TAG)).toEqual([
      expect.objectContaining({ sessionId: "s-late", lastModified: 1_000 }),
      expect.objectContaining({ sessionId: "s-listed", lastModified: 100 }),
    ])
  })

  it("読み直せなかったときは、持っている一覧のまま", async () => {
    const reads = scriptedRead([
      () => Promise.resolve([sessionInfo("s-work", 200, TAG)]),
      () => Promise.reject(new Error("架空の読み取り失敗")),
    ])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect(await catalog.refresh()).toBe("kept")
    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual(["s-work"])
  })

  it("後から始めた読み直しが先に終わったら、遅れて終わった古い読み直しは採らない", async () => {
    const slow = Promise.withResolvers<unknown>()
    const reads = scriptedRead([
      () => Promise.resolve([]),
      () => slow.promise,
      () => Promise.resolve([sessionInfo("s-fresh", 300, TAG)]),
    ])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    const older = catalog.refresh()
    expect(await catalog.refresh()).toBe("refreshed")
    slow.resolve([sessionInfo("s-stale", 100, TAG)])
    expect(await older).toBe("kept")

    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual(["s-fresh"])
  })

  it("最初に読めなかったときは、切り替え先が空", async () => {
    const reads = scriptedRead([() => Promise.reject(new Error("架空の読み取り失敗"))])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect(await catalog.listChoices(TAG)).toEqual([])
  })
})

const LEGACY_SESSIONS = [
  sessionRecord({ sessionId: "s-legacy", lastModified: 900, tag: "tsukumo:架空のパック" }),
  sessionRecord({
    sessionId: "s-legacy-chat",
    lastModified: 800,
    tag: "tsukumo:架空のパック:chat",
  }),
]

describe("createSessionCatalog の昔の印", () => {
  it.each<[string, string, string]>([
    ["目印の無い昔の仕事の印は、既定のポートの一覧に並ぶ", TAG, "s-legacy"],
    ["目印の無い昔の雑談の印は、既定のポートの雑談の一覧に並ぶ", CHAT_TAG, "s-legacy-chat"],
    [
      "目印の無い昔の印は、ほかのポートの一覧にも並ぶ（ポートでは絞らない）",
      SECOND_TAG,
      "s-legacy",
    ],
  ])("%s", async (_name, tag, expected) => {
    expect((await listChoicesOf(LEGACY_SESSIONS, tag)).map((choice) => choice.sessionId)).toEqual([
      expected,
    ])
  })
})

describe("createSessionCatalog の noteMarked", () => {
  it("印にも読んだ一覧にも無いセッションを初めて載せたときだけ listed", async () => {
    const reads = scriptedRead([() => Promise.resolve([sessionInfo("s-read", 200, TAG)])])
    const catalog = createSessionCatalog({
      read: reads.read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect(await catalog.noteMarked(checkedSessionId("s-new"), TAG)).toBe("listed")
    expect(await catalog.noteMarked(checkedSessionId("s-new"), TAG)).toBe("known")
    expect(await catalog.noteMarked(checkedSessionId("s-read"), TAG)).toBe("known")
    expect(await catalog.noteMarked(checkedSessionId("s-other"), "架空の読めない印")).toBe("known")
  })
})

describe("createSessionCatalog の listedIds", () => {
  it("ほかのパックの分・印の無い分・このプロセスが印を付けた分を、どれも一覧にあるIDに数える", async () => {
    const catalog = catalogOf([
      sessionInfo("s-work", 200, TAG),
      sessionInfo("s-other-pack", 150, "tsukumo:別の架空のパック@1"),
      { sessionId: "s-unmarked", lastModified: 100, cwd: CWD },
    ])
    await catalog.noteMarked(checkedSessionId("s-new"), TAG)

    expect(await catalog.listedIds()).toEqual({
      kind: "read",
      ids: new Set(["s-work", "s-other-pack", "s-unmarked", "s-new"]),
    })
  })

  it("一度も読めていなければ unread で、読み直せたら read になる", async () => {
    const catalog = createSessionCatalog({
      read: scriptedRead([
        () => Promise.reject(new Error("架空の読み取り失敗")),
        () => Promise.resolve([sessionInfo("s-work", 200, TAG)]),
      ]).read,
      now: () => 1_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
    })

    expect(await catalog.listedIds()).toEqual({ kind: "unread" })

    await catalog.refresh()
    expect(await catalog.listedIds()).toEqual({ kind: "read", ids: new Set(["s-work"]) })
  })
})

describe("createSessionCatalog の rename", () => {
  function renameCatalog(
    reads: readonly (() => Promise<unknown>)[],
    writeTitle: () => Promise<"written" | "failed">,
  ) {
    const written: string[] = []
    const catalog = createSessionCatalog({
      read: scriptedRead(reads).read,
      now: () => 3_000,
      cwd: CWD,
      ...pinlessCatalogPorts(),
      writeTitle: (sessionId, title) => {
        written.push(`${sessionId}:${title}`)
        return writeTitle()
      },
    })
    return { catalog, written }
  }

  const READ = () =>
    Promise.resolve([
      sessionRecord({ sessionId: "s-a", lastModified: 2_000, tag: TAG }),
      sessionRecord({ sessionId: "s-b", lastModified: 1_000, tag: TAG }),
    ])

  it("書けたら、その行の見出しを付けた題にした一覧を返し、ほかの行は変えない", async () => {
    const { catalog, written } = renameCatalog([READ], () => Promise.resolve("written"))

    expect(await catalog.rename(checkedSessionId("s-b"), "架空の付けた題", TAG)).toEqual({
      kind: "renamed",
      choices: [choiceOf("s-a", 2_000), choiceOf("s-b", 1_000, { heading: "架空の付けた題" })],
    })
    expect(written).toEqual(["s-b:架空の付けた題"])
    expect((await catalog.listChoices(TAG))[1]?.heading).toBe("架空の付けた題")
  })

  it("書けた題を受け取ったら、書かずにその行の見出しへ重ねる", async () => {
    const { catalog, written } = renameCatalog([READ], () => Promise.resolve("written"))

    catalog.noteTitled(checkedSessionId("s-b"), "架空の Claude の題")

    expect((await catalog.listChoices(TAG))[1]?.heading).toBe("架空の Claude の題")
    expect(written).toEqual([])
  })

  it("書けなければ見出しを重ねずに failed", async () => {
    const { catalog } = renameCatalog([READ], () => Promise.resolve("failed"))

    expect(await catalog.rename(checkedSessionId("s-b"), "架空の付けた題", TAG)).toEqual({
      kind: "failed",
    })
    expect((await catalog.listChoices(TAG))[1]?.heading).toBe("架空のセッション")
  })

  it("読み直した行の最終更新が書いた時刻より古いうちは付けた題を重ね、追いついたら SDK の見出しを出す", async () => {
    const { catalog } = renameCatalog(
      [
        READ,
        () =>
          Promise.resolve([
            sessionRecord({
              sessionId: "s-b",
              lastModified: 2_999,
              summary: "架空の古い読み",
              tag: TAG,
            }),
          ]),
        () =>
          Promise.resolve([
            sessionRecord({
              sessionId: "s-b",
              lastModified: 3_000,
              summary: "架空の SDK の題",
              tag: TAG,
            }),
          ]),
      ],
      () => Promise.resolve("written"),
    )
    await catalog.rename(checkedSessionId("s-b"), "架空の付けた題", TAG)

    await catalog.refresh()
    expect((await catalog.listChoices(TAG))[0]?.heading).toBe("架空の付けた題")

    await catalog.refresh()
    expect((await catalog.listChoices(TAG))[0]?.heading).toBe("架空の SDK の題")
  })
})
