import { describe, expect, it } from "vitest"

import type { AutoMemoryFile } from "../../../../src/server/auto-memory/core/auto-memory-entry.ts"
import {
  type AutoMemoryDirectoryReading,
  readAutoMemory,
} from "../../../../src/server/auto-memory/core/auto-memory-read.ts"
import type { AutoMemoryReport } from "../../../../src/shared/auto-memory/auto-memory.ts"
import {
  AUTO_MEMORY_SOURCE,
  type ContextUsageItem,
  type ContextUsageReport,
  UNAVAILABLE_CONTEXT_USAGE,
} from "../../../../src/shared/usage/context-usage.ts"
import { readyContextUsage } from "../../../fixture/context-usage.ts"

const DIRECTORY = "/架空/.claude/projects/-架空-リポジトリ/memory"

const INDEX_ROW = {
  name: `${DIRECTORY}/MEMORY.md`,
  source: AUTO_MEMORY_SOURCE,
  tokens: 800,
} satisfies ContextUsageItem

const EMPTY_READING = { kind: "read", files: [] } satisfies AutoMemoryDirectoryReading

/** 内訳と読みを差し替えて写しを組み、読む口へ渡ったディレクトリも返す。 */
async function readWith(
  usage: ContextUsageReport,
  reading: AutoMemoryDirectoryReading = EMPTY_READING,
): Promise<{ readonly report: AutoMemoryReport; readonly asked: readonly string[] }> {
  const asked: string[] = []
  const report = await readAutoMemory({
    readContextUsage: () => Promise.resolve(usage),
    readAutoMemoryDirectory: (directory) => {
      asked.push(directory)
      return Promise.resolve(reading)
    },
  })
  return { report, asked }
}

function usageWithMemoryFiles(memoryFiles: readonly ContextUsageItem[]): ContextUsageReport {
  return readyContextUsage({ memoryFiles })
}

function file(fileName: string, text: string, updatedAtEpochMilliseconds = 1000): AutoMemoryFile {
  return { fileName, text, updatedAtEpochMilliseconds }
}

function head(lines: readonly string[], body = "本文"): string {
  return ["---", ...lines, "---", "", body].join("\n")
}

async function entriesOf(reading: AutoMemoryDirectoryReading) {
  const { report } = await readWith(usageWithMemoryFiles([INDEX_ROW]), reading)
  return report.kind === "ready" ? report.entries : []
}

describe("readAutoMemory", () => {
  it("相対の MEMORY.md では not-loaded で、cwd を読みに行かない", async () => {
    const { report, asked } = await readWith(
      usageWithMemoryFiles([{ name: "MEMORY.md", source: AUTO_MEMORY_SOURCE, tokens: 800 }]),
    )

    expect(report).toEqual({ kind: "not-loaded" })
    expect(asked).toEqual([])
  })

  it("自動の記憶の行が無い・名前が MEMORY.md でない・種類が違う行は not-loaded で、読みに行かない", async () => {
    const cases: readonly (readonly ContextUsageItem[])[] = [
      [],
      [{ ...INDEX_ROW, name: `${DIRECTORY}/OTHER-MEMORY.md` }],
      [{ ...INDEX_ROW, source: "Project" }],
    ]

    for (const memoryFiles of cases) {
      const { report, asked } = await readWith(usageWithMemoryFiles(memoryFiles))
      expect(report).toEqual({ kind: "not-loaded" })
      expect(asked).toEqual([])
    }
  })

  it("絶対パスの MEMORY.md なら、その親を読む口へ渡して ready", async () => {
    const { report, asked } = await readWith(
      usageWithMemoryFiles([{ name: "CLAUDE.md", source: "Project", tokens: 10 }, INDEX_ROW]),
    )

    expect(asked).toEqual([DIRECTORY])
    expect(report).toEqual({ kind: "ready", directory: DIRECTORY, entries: [] })
  })

  it("内訳が取れないときは unavailable で、読みに行かない", async () => {
    const { report, asked } = await readWith(UNAVAILABLE_CONTEXT_USAGE)

    expect(report).toEqual({ kind: "unavailable" })
    expect(asked).toEqual([])
  })

  it("ディレクトリが無ければ空の ready、読めなければ unavailable", async () => {
    const usage = usageWithMemoryFiles([INDEX_ROW])

    expect((await readWith(usage, { kind: "missing" })).report).toEqual({
      kind: "ready",
      directory: DIRECTORY,
      entries: [],
    })
    expect((await readWith(usage, { kind: "unreadable" })).report).toEqual({
      kind: "unavailable",
    })
  })

  it("索引が名指す順 → 索引に無いものを新しい順（同時刻は名前順）に並べ、名指すのに無いファイルは出さない", async () => {
    const entries = await entriesOf({
      kind: "read",
      indexText: [
        "- [二つ目](second.md) — 架空の索引の行",
        "- [無い](absent.md) — 名指すのにファイルが無い",
        "- [一つ目](first.md) — 架空の索引の行",
        "- [二つ目をもう一度](second.md)",
        "- [下のディレクトリ](sub/nested.md)",
      ].join("\n"),
      files: [
        file("first.md", head(["name: 一つ目"]), 100),
        file("old.md", head(["name: 古い"]), 200),
        file("b-same.md", head(["name: 同時刻B"]), 300),
        file("a-same.md", head(["name: 同時刻A"]), 300),
        file("second.md", head(["name: 二つ目"]), 50),
        file("nested.md", head(["name: 下と同じ名前"]), 10),
      ],
    })

    expect(entries.map((entry) => [entry.fileName, entry.indexed])).toEqual([
      ["second.md", true],
      ["first.md", true],
      ["a-same.md", false],
      ["b-same.md", false],
      ["old.md", false],
      ["nested.md", false],
    ])
  })

  it("頭の name・description・type を読み、本文は頭を外したもの", async () => {
    const [entry] = await entriesOf({
      kind: "read",
      files: [
        file(
          "fictional.md",
          head(
            ['name: "架空の記憶"', "description: 架空の説明: コロンを含む", "type: feedback"],
            "# 架空の本文",
          ),
          1234,
        ),
      ],
    })

    expect(entry).toEqual({
      fileName: "fictional.md",
      title: "架空の記憶",
      description: "架空の説明: コロンを含む",
      type: { kind: "known", value: "feedback" },
      updatedAtEpochMilliseconds: 1234,
      indexed: false,
      body: "# 架空の本文",
    })
  })

  it("type が頭に無ければ metadata の下の type を読み、知らない語は other", async () => {
    const entries = await entriesOf({
      kind: "read",
      files: [
        file(
          "nested-type.md",
          head(["name: 入れ子", "metadata:", "  node_type: memory", "  type: project"]),
          2,
        ),
        file("unknown-type.md", head(["name: 知らない", "type: 架空の種類"]), 1),
      ],
    })

    expect(entries.map((entry) => entry.type)).toEqual([
      { kind: "known", value: "project" },
      { kind: "other", raw: "架空の種類" },
    ])
  })

  it("頭が無い・閉じていないファイルは、名前から題を作り、種類は none、本文は全文", async () => {
    const unclosed = "---\nname: 閉じていない\n\n架空の本文"
    const entries = await entriesOf({
      kind: "read",
      files: [
        file("no-head.md", "# 架空の見出し\n\n架空の本文", 2),
        file("unclosed.md", unclosed, 1),
      ],
    })

    expect(
      entries.map(({ title, type, body, description }) => ({ title, type, body, description })),
    ).toEqual([
      {
        title: "no-head",
        type: { kind: "none" },
        body: "# 架空の見出し\n\n架空の本文",
        description: undefined,
      },
      { title: "unclosed", type: { kind: "none" }, body: unclosed, description: undefined },
    ])
  })
})
