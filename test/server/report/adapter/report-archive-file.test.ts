import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createReportArchiveStore } from "../../../../src/server/report/adapter/report-archive-file.ts"
import type { ReportArchiveImageCopy } from "../../../../src/server/report/core/archive/report-archive-port.ts"
import type { ReportArchiveEntry } from "../../../../src/shared/session/report-archive.ts"
import { a2uiParts } from "../../../fixture/a2ui-component.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { localEpochMs } from "../../../fixture/local-time.ts"
import { reportArchiveEntry } from "../../../fixture/report-archive.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const root = useTempDir("report-archive")

const FIRST_ID = "2026-01-02-030405-toolu_1"
const FIRST_PATH = join("2026-01-02", "030405-toolu_1")
const SECOND_ID = "2026-01-02-040506-toolu_2"
const SECOND_PATH = join("2026-01-02", "040506-toolu_2")

/** 中身は見られない、架空の3バイトの画像。 */
const IMAGE: ReportArchiveImageCopy = {
  file: "1.png",
  image: { mediaType: "image/png", content: new Uint8Array([1, 2, 3]) },
}

/** ディレクトリが無いので書けない画像。 */
const UNWRITABLE_IMAGE: ReportArchiveImageCopy = { ...IMAGE, file: join("無い場所", "1.png") }

function openStore(directory: string = root()) {
  const failures: unknown[] = []
  const store = createReportArchiveStore({
    directory,
    reportFailure: (error) => {
      failures.push(error)
    },
  })
  return { store, failures }
}

function readStored(path: string): object {
  return JSON.parse(readFileSync(join(root(), path, "report.json"), "utf8"))
}

function writeStored(path: string, text: string): void {
  mkdirSync(join(root(), path), { recursive: true })
  writeFileSync(join(root(), path, "report.json"), text)
}

/** 置いた1件の `report.json` の欄だけを差し替える。 */
function overwriteStored(path: string, fields: object): void {
  writeStored(path, JSON.stringify({ ...readStored(path), ...fields }))
}

const namesIn = (date: string): readonly string[] => readdirSync(join(root(), date))

describe("createReportArchiveStore（置く）", () => {
  it("1件を日付のディレクトリの下に、report.json と画像で置く", async () => {
    const { store, failures } = openStore()

    await store.put(
      reportArchiveEntry(FIRST_ID, {
        taskIds: ["T-1", "T-a"],
        images: [{ path: "/架空/after.png", file: "1.png", width: 30, height: 40 }],
        closing: {
          kind: "speech",
          pack: characterPackName("fictional"),
          text: "架空の締めのセリフ",
          expression: "proud",
        },
      }),
      [IMAGE],
    )

    expect(readStored(FIRST_PATH)).toMatchObject({
      v: 1,
      at: expect.stringMatching(/^2026-01-02T03:04:05[+-]\d{2}:\d{2}$/),
      sessionId: "fictional-session",
      project: "架空プロジェクト",
      taskIds: ["T-1", "T-a"],
      task: { id: "T-1", name: "架空の作業", outcome: "finished", genre: "work" },
      conclusion: "架空の結論",
      changeSummary: { kind: "none" },
      images: [{ path: "/架空/after.png", file: "1.png", width: 30, height: 40 }],
      closing: { pack: "fictional", text: "架空の締めのセリフ", expression: "proud" },
    })
    expect([...readFileSync(join(root(), FIRST_PATH, "images", "1.png"))]).toEqual([1, 2, 3])
    expect(failures).toEqual([])
  })

  it("根の Report のやり取りの題は report.json に残さない", async () => {
    const { store } = openStore()
    const components = a2uiParts(
      { id: "root", component: "Report", turnTitle: "架空の題", children: ["p1"] },
      { id: "p1", component: "Paragraph", text: "架空の段落" },
    )
    const { content } = reportArchiveEntry(FIRST_ID)

    await store.put(reportArchiveEntry(FIRST_ID, { content: { ...content, components } }), [])

    expect(readStored(FIRST_PATH)).toHaveProperty("components.0.component", "Report")
    expect(readStored(FIRST_PATH)).not.toHaveProperty("components.0.turnTitle")
  })

  it("組み立ての途中は、日付のディレクトリに一時の名前だけが見える", async () => {
    const { store } = openStore()
    const seen: string[] = []
    const watched = {
      ...reportArchiveEntry(FIRST_ID),
      get conclusion() {
        seen.push(...namesIn("2026-01-02"))
        return "架空の結論"
      },
    }

    await store.put(watched, [IMAGE])

    expect(seen).toEqual([expect.stringMatching(/^030405-toolu_1\.[0-9a-f]{12}\.tmp$/)])
    expect(namesIn("2026-01-02")).toEqual(["030405-toolu_1"])
  })

  it("置けたら前の1件を消す", async () => {
    const { store } = openStore()
    const first = reportArchiveEntry(FIRST_ID)
    await store.put(first, [IMAGE])

    await store.put(reportArchiveEntry(SECOND_ID), [], first.id)

    expect(namesIn("2026-01-02")).toEqual(["040506-toolu_2"])
  })

  it("置けなければ失敗を知らせて前の1件を残し、書きかけを残さず、次の書き込みは続く", async () => {
    const { store, failures } = openStore()
    const first = reportArchiveEntry(FIRST_ID)
    await store.put(first, [IMAGE])

    await store.put(reportArchiveEntry(SECOND_ID), [UNWRITABLE_IMAGE], first.id)

    expect(failures).toHaveLength(1)
    expect(namesIn("2026-01-02")).toEqual(["030405-toolu_1"])

    await store.put(reportArchiveEntry(SECOND_ID), [IMAGE], first.id)
    expect(namesIn("2026-01-02")).toEqual(["040506-toolu_2"])
  })

  it("同じ ID の1件があれば、後の1件が残る", async () => {
    const { store, failures } = openStore()
    const first = reportArchiveEntry(FIRST_ID)
    await store.put(first, [IMAGE])

    await store.put(reportArchiveEntry(FIRST_ID, { conclusion: "後の結論" }), [], first.id)

    expect(readStored(FIRST_PATH)).toMatchObject({ conclusion: "後の結論" })
    expect(readdirSync(join(root(), FIRST_PATH, "images"))).toEqual([])
    expect(failures).toEqual([])
  })
})

describe("createReportArchiveStore（書き直す）", () => {
  it("置くのを待たずに頼んでも、置いたあとに report.json だけが替わる", async () => {
    const { store } = openStore()

    void store.put(reportArchiveEntry(FIRST_ID), [IMAGE])
    await store.rewrite(reportArchiveEntry(FIRST_ID, { conclusion: "後の結論" }))

    expect(readStored(FIRST_PATH)).toMatchObject({ conclusion: "後の結論" })
    expect(readdirSync(join(root(), FIRST_PATH)).toSorted()).toEqual(["images", "report.json"])
    expect(existsSync(join(root(), FIRST_PATH, "images", "1.png"))).toBe(true)
  })

  it("消された1件は復活させず、失敗とも知らせない", async () => {
    const { store, failures } = openStore()
    await store.put(reportArchiveEntry(FIRST_ID), [])
    rmSync(join(root(), FIRST_PATH), { recursive: true })

    await store.rewrite(reportArchiveEntry(FIRST_ID))

    expect(namesIn("2026-01-02")).toEqual([])
    expect(failures).toEqual([])
  })

  it("書けなければ失敗を知らせ、前の中身を残す", async () => {
    const { store, failures } = openStore()
    mkdirSync(join(root(), SECOND_PATH, "report.json"), { recursive: true })
    writeFileSync(join(root(), SECOND_PATH, "report.json", "inner.txt"), "元の中身")

    await store.rewrite(reportArchiveEntry(SECOND_ID))

    expect(failures).toHaveLength(1)
    expect(readdirSync(join(root(), SECOND_PATH))).toEqual(["report.json"])
  })
})

/** どの欄も空でない1件。 */
const FULL_ENTRY = reportArchiveEntry(FIRST_ID, {
  taskIds: ["T-1", "T-a"],
  content: {
    keyFigures: ["架空の数A", "架空の数B", "架空の数C"].map((label) => ({
      before: "2",
      value: "1",
      total: "",
      label,
      series: [3, 2, 1],
      better: "down",
      target: "",
      targetGap: "",
      change: "",
    })),
    favor: "架空のお願い",
    checks: [
      {
        status: "ok",
        label: "架空の検証",
        figure: "3 件",
        command: "架空の検証コマンド",
        detail: "",
        howToVerify: "",
        supports: ["sec"],
      },
    ],
    components: a2uiParts(
      { id: "root", component: "Report", conclusion: ["架空の結論"], children: ["sec"] },
      { id: "sec", component: "Section", heading: "架空の節", children: ["p"] },
      { id: "p", component: "Paragraph", text: "架空の本文。" },
    ),
    changeSummary: {
      kind: "counted",
      changed: [{ path: "架空/a.ts", change: "modified" }],
      files: 1,
      added: 2,
      removed: 3,
      mixed: false,
    },
    verification: {
      kind: "checked",
      stages: [
        { name: "test", result: "passed", count: { kind: "counted", tests: 3 } },
        { name: "typecheck", result: "carried", count: { kind: "none" } },
      ],
    },
    map: {
      view: {
        level: 1,
        boxes: [],
        edges: [],
        intendedEdges: [],
        closedCount: 0,
        findings: [],
      },
      files: [{ path: "架空/a.ts", boxes: ["架空の箱"] }],
      middles: [{ id: "架空の箱", title: "架空の箱の名" }],
      drift: [{ from: "架空の箱", to: "別の箱", sample: { from: "架空/a.ts", to: "架空/b.ts" } }],
    },
    unshelvedImages: [{ path: "/架空/before.png", cause: "missing" }],
  },
  timing: {
    phaseTimes: [
      {
        kind: "phase",
        label: "1/3 架空の段",
        start: { kind: "known", milliseconds: 0 },
        duration: { kind: "known", milliseconds: 60_000 },
        absence: "none",
      },
      {
        kind: "parallel",
        label: "並列 2–3",
        start: { kind: "known", milliseconds: 60_000 },
        wall: { kind: "unknown" },
        absence: "skipped",
        phases: [
          {
            label: "2/3 架空の段",
            start: { kind: "unknown" },
            duration: { kind: "unknown" },
            absence: "not-started",
          },
        ],
      },
    ],
    checkRuns: [{ runs: 2, duration: { kind: "known", milliseconds: 1_000 } }],
  },
  images: [{ path: "/架空/after.png", file: "1.png", width: 30, height: 40 }],
  closing: {
    kind: "speech",
    pack: characterPackName("fictional"),
    text: "架空の締めのセリフ",
    expression: "proud",
  },
})

describe("createReportArchiveStore（1件を読む）", () => {
  it("書いて読むと同じ値になり、落ちた部品は無い", async () => {
    const { store } = openStore()
    await store.put(FULL_ENTRY, [IMAGE])

    expect(await store.read(FULL_ENTRY.id)).toEqual({
      kind: "found",
      report: { ...FULL_ENTRY, droppedCount: 0 },
    })
  })

  it("締めのセリフも地図も無い1件は、無いまま読める", async () => {
    const { store } = openStore()
    const entry = reportArchiveEntry(FIRST_ID)
    await store.put(entry, [])

    expect(await store.read(entry.id)).toEqual({
      kind: "found",
      report: { ...entry, droppedCount: 0 },
    })
  })

  it("今のカタログに無い部品だけを落として数え、通った部品は残す", async () => {
    const { store } = openStore()
    await store.put(FULL_ENTRY, [IMAGE])
    overwriteStored(FIRST_PATH, {
      components: [
        ...FULL_ENTRY.content.components,
        { id: "old", component: "架空の古い部品", text: "架空" },
      ],
    })

    expect(await store.read(FULL_ENTRY.id)).toMatchObject({
      kind: "found",
      report: { content: { components: FULL_ENTRY.content.components }, droppedCount: 1 },
    })
  })

  it("根の Report が今の形に合わなくても、結論・お願い・検証は読める", async () => {
    const { store } = openStore()
    await store.put(FULL_ENTRY, [IMAGE])
    const [, ...rest] = FULL_ENTRY.content.components
    overwriteStored(FIRST_PATH, {
      components: [{ id: "root", component: "Report", conclusion: 0 }, ...rest],
    })

    expect(await store.read(FULL_ENTRY.id)).toMatchObject({
      kind: "found",
      report: {
        conclusion: "架空の結論",
        content: { favor: "架空のお願い", checks: [{ label: "架空の検証" }], components: rest },
        droppedCount: 1,
      },
    })
  })

  it("地図だけが今の形に合わなければ、地図の無いレポートとして読む", async () => {
    const { store } = openStore()
    await store.put(FULL_ENTRY, [IMAGE])
    overwriteStored(FIRST_PATH, { map: { view: "古い形" } })

    const { map: _map, ...content } = FULL_ENTRY.content
    expect(await store.read(FULL_ENTRY.id)).toEqual({
      kind: "found",
      report: { ...FULL_ENTRY, content, droppedCount: 0 },
    })
  })

  it("無い1件は missing", async () => {
    const { store } = openStore()

    expect(await store.read(FULL_ENTRY.id)).toEqual({ kind: "missing" })
  })
})

describe("createReportArchiveStore（一覧）", () => {
  const SECOND_ENTRY = reportArchiveEntry(SECOND_ID)
  const NEXT_DAY_ENTRY = reportArchiveEntry("2026-01-03-000102-toolu_3")

  const readable = (entry: ReportArchiveEntry) => ({
    kind: "readable",
    id: entry.id,
    at: entry.at,
    sessionId: entry.sessionId,
    project: entry.project,
    task: entry.task,
    taskIds: entry.taskIds,
    conclusion: entry.conclusion,
  })

  it("保存先がまだ無ければ空の一覧", async () => {
    const { store } = openStore(join(root(), "まだ無い"))

    expect(await store.list()).toEqual({ kind: "listed", rows: [] })
  })

  it("保存先を読めなければ、空の一覧と別の語で返す", async () => {
    writeFileSync(join(root(), "ファイル"), "ディレクトリでない")
    const { store } = openStore(join(root(), "ファイル"))

    expect(await store.list()).toEqual({ kind: "unreadable" })
  })

  it("一覧に出す欄だけを新しい順に並べ、頼んだばかりの書き込みも載せる", async () => {
    const { store } = openStore()
    void store.put(FULL_ENTRY, [IMAGE])
    void store.put(NEXT_DAY_ENTRY, [])
    void store.put(SECOND_ENTRY, [])

    expect(await store.list()).toEqual({
      kind: "listed",
      rows: [readable(NEXT_DAY_ENTRY), readable(SECOND_ENTRY), readable(FULL_ENTRY)],
    })
  })

  it.each([
    ["版が未知", (text: string) => text.replace('"v":1', '"v":2')],
    ["JSON が壊れている", (text: string) => text.slice(0, -1)],
    ["タスクが無い", (text: string) => text.replace('"task":', '"旧い欄":')],
    ["タスクの ID の並びが空", (text: string) => text.replace('["T-1"]', "[]")],
    [
      "変更の量が古い形",
      (text: string) => text.replace('"changeSummary":{', '"changeSummary":{"x":{'),
    ],
  ])(
    "%s 1件は、一覧を止めずに読めない1件として載り、1件の側も同じ判定になる",
    async (_name, breakText) => {
      const { store } = openStore()
      await store.put(NEXT_DAY_ENTRY, [])
      await store.put(SECOND_ENTRY, [])
      const path = join(root(), SECOND_PATH, "report.json")
      writeStored(SECOND_PATH, breakText(readFileSync(path, "utf8")))

      expect(await store.list()).toEqual({
        kind: "listed",
        rows: [readable(NEXT_DAY_ENTRY), { kind: "unreadable", id: SECOND_ENTRY.id }],
      })
      expect(await store.read(SECOND_ENTRY.id)).toEqual({ kind: "unreadable" })
    },
  )

  it("report.json の無い1件も、読めない1件として載る", async () => {
    const { store } = openStore()
    mkdirSync(join(root(), SECOND_PATH), { recursive: true })

    expect(await store.list()).toEqual({
      kind: "listed",
      rows: [{ kind: "unreadable", id: SECOND_ENTRY.id }],
    })
    expect(await store.read(SECOND_ENTRY.id)).toEqual({ kind: "unreadable" })
  })

  it("日付と1件の名前の形に合わないものは飛ばす", async () => {
    const { store } = openStore()
    await store.put(SECOND_ENTRY, [])
    writeFileSync(join(root(), "2026-01-04"), "日付の名のファイル")
    for (const path of [
      join("2026-01-02", "030405-toolu_1.0123456789ab.tmp"),
      join("2026-01-02", "架空の名前"),
      join("2026-01", "02-030405-toolu_1"),
    ]) {
      mkdirSync(join(root(), path), { recursive: true })
    }

    expect(await store.list()).toEqual({ kind: "listed", rows: [readable(SECOND_ENTRY)] })
  })
})

describe("createReportArchiveStore（消す）", () => {
  it("1件を画像ごと消し、2回目も消せたと答える", async () => {
    const { store, failures } = openStore()
    await store.put(FULL_ENTRY, [IMAGE])

    expect(await store.remove(FULL_ENTRY.id)).toBe(true)

    expect(namesIn("2026-01-02")).toEqual([])
    expect(await store.list()).toEqual({ kind: "listed", rows: [] })
    expect(await store.remove(FULL_ENTRY.id)).toBe(true)
    expect(failures).toEqual([])
  })

  it("消せなければ失敗を知らせ、消せなかったと答える", async () => {
    writeFileSync(join(root(), "ファイル"), "ディレクトリでない")
    const { store, failures } = openStore(join(root(), "ファイル"))

    expect(await store.remove(FULL_ENTRY.id)).toBe(false)
    expect(failures).toHaveLength(1)
  })
})

describe("createReportArchiveStore（画像を引く）", () => {
  const PNG: ReportArchiveImageCopy = {
    file: "1.png",
    image: {
      mediaType: "image/png",
      content: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]),
    },
  }

  it("その1件に写した画像だけを返す", async () => {
    const { store } = openStore()
    await store.put(FULL_ENTRY, [PNG])
    const other = reportArchiveEntry(SECOND_ID)
    await store.put(other, [])

    expect(store.findImage(FULL_ENTRY.id, "1.png")).toEqual(PNG.image)
    expect(store.findImage(FULL_ENTRY.id, "2.png")).toBeUndefined()
    expect(store.findImage(other.id, "1.png")).toBeUndefined()
  })
})

describe("createReportArchiveStore（ID を作る）", () => {
  it("ローカルの日時と toolUseId から作る", () => {
    const { store } = openStore()

    expect(store.issueId(localEpochMs("2026-01-02T03:04:05.678"), "toolu_1")).toBe(FIRST_ID)
  })

  it("パスに組めない toolUseId は、失敗を知らせて undefined", () => {
    const { store, failures } = openStore()

    expect(store.issueId(localEpochMs("2026-01-02T03:04:05"), "../toolu_1")).toBeUndefined()
    expect(failures).toHaveLength(1)
  })
})
