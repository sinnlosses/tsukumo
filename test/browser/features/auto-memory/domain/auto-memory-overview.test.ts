import { describe, expect, it } from "vitest"

import {
  autoMemoryOverviewOf,
  autoMemoryTabStopsOf,
} from "../../../../../src/browser/features/auto-memory/domain/auto-memory-overview.ts"
import type {
  AutoMemoryEntry,
  AutoMemoryType,
} from "../../../../../src/shared/auto-memory/auto-memory.ts"

function entry(
  fileName: string,
  updatedAtEpochMilliseconds: number,
  overrides: Partial<AutoMemoryEntry> = {},
): AutoMemoryEntry {
  return {
    fileName,
    title: `架空の${fileName}`,
    type: { kind: "none" },
    updatedAtEpochMilliseconds,
    indexed: true,
    body: "",
    ...overrides,
  }
}

function ready(entries: readonly AutoMemoryEntry[]) {
  return { kind: "ready", directory: "/架空", entries } as const
}

describe("autoMemoryOverviewOf", () => {
  it.each([
    ["届く前", { kind: "pending" }, "pending"],
    ["unavailable", { kind: "unavailable" }, "pending"],
    ["not-loaded", { kind: "not-loaded" }, "not-loaded"],
    ["entries が空", ready([]), "empty"],
  ] as const)("%s は %s", (_, report, kind) => {
    expect(autoMemoryOverviewOf(report, "語").kind).toBe(kind)
  })

  it("最近の更新は索引の中から新しい順に3件で、同時刻は名前の順。索引の外は畳みへ回る", () => {
    const overview = autoMemoryOverviewOf(
      ready([
        entry("old.md", 1),
        entry("b.md", 5),
        entry("a.md", 5),
        entry("loose.md", 9, { indexed: false }),
        entry("new.md", 7),
      ]),
      " ",
    )

    expect(overview.kind === "browse" && overview.recent.map((e) => e.fileName)).toEqual([
      "new.md",
      "a.md",
      "b.md",
    ])
    expect(autoMemoryTabStopsOf(overview, true).map((stop) => stop.fileName ?? stop.domId)).toEqual(
      ["new.md", "a.md", "b.md", "auto-memory-unindexed-head", "loose.md"],
    )
    expect(
      autoMemoryTabStopsOf(overview, false).map((stop) => stop.fileName ?? stop.domId),
    ).toEqual(["new.md", "a.md", "b.md", "auto-memory-unindexed-head"])
  })

  it("種類は known の決まった順・other の初出の順・種類なしの順に並び、0件の種類は出さない", () => {
    const typed = (fileName: string, type: AutoMemoryType) => entry(fileName, 0, { type })
    const overview = autoMemoryOverviewOf(
      ready([
        typed("1.md", { kind: "none" }),
        typed("2.md", { kind: "other", raw: "架空の種類" }),
        typed("3.md", { kind: "known", value: "project" }),
        typed("4.md", { kind: "known", value: "user" }),
        typed("5.md", { kind: "known", value: "project" }),
      ]),
      "",
    )

    expect(overview.kind === "browse" && overview.types).toEqual([
      { label: "user", count: 1 },
      { label: "project", count: 2 },
      { label: "架空の種類", count: 1 },
      { label: "種類なし", count: 1 },
    ])
  })

  it("探す語は題・説明・名前に大小を区別せず当て、写しの順で返す", () => {
    const overview = autoMemoryOverviewOf(
      ready([
        entry("x.md", 0, { title: "Release の窓" }),
        entry("y.md", 0, { description: "架空の release 手順" }),
        entry("release.md", 0),
        entry("z.md", 0),
      ]),
      "RELEASE",
    )

    expect(overview.kind === "search" && overview.matches.map((e) => e.fileName)).toEqual([
      "x.md",
      "y.md",
      "release.md",
    ])
  })

  it("探す語は字の分解の違いを畳んで、名前・題・説明に当てる", () => {
    const overview = autoMemoryOverviewOf(
      ready([
        entry("café.md", 0, { title: "架空" }),
        entry("t.md", 0, { title: "café の窓" }),
        entry("d.md", 0, { title: "架空", description: "café の手順" }),
        entry("z.md", 0, { title: "架空" }),
      ]),
      "café",
    )

    expect(overview.kind === "search" && overview.matches.map((e) => e.fileName)).toEqual([
      "café.md",
      "t.md",
      "d.md",
    ])
  })
})
