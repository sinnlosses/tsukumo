// 架空の小さな地図（大2つ・中3つ・小4つ・外の世界1つ）。値は毎回新しく作るので、テストが欄を書き換えてよい。

import { parseArchitectureMap } from "../../../src/server/architecture-map/core/map-parse.ts"
import type { ArchitectureMap } from "../../../src/shared/architecture-map/architecture-map.ts"

export type SampleMap = ReturnType<typeof sampleMap>

/** `sampleMap()` を読み手に通した形。 */
export function loadedMap(): ArchitectureMap {
  const parsed = parseArchitectureMap(JSON.stringify(sampleMap()))
  if (parsed.kind !== "map") {
    throw new Error("サンプルの地図が読めない")
  }
  return parsed.map
}

/** 区画を書いた `sampleMap()`。`app`→`front`・`server`→`back`（`title` 無し）・`vault`→`outside`。 */
export function sampleLanedMap() {
  const map = sampleMap()
  const laneOf: Readonly<Record<string, string>> = {
    app: "front",
    server: "back",
    vault: "outside",
  }
  return {
    ...map,
    lanes: [
      { id: "front", title: "表側", kind: "runtime" },
      { id: "back", kind: "runtime" },
      { id: "outside", title: "外", kind: "external" },
    ],
    boxes: map.boxes.map((box) => ({ ...box, lane: laneOf[box.id] })),
  }
}

/**
 * 承知した兆候と傾向を足した `sampleMeasuredMap()`。
 * `server/store` の不安定な土台は承知済みで、`app/view` の理由の空白は知らせる兆候のまま。
 */
export function sampleAcknowledgedMap() {
  const map = sampleMeasuredMap()
  return {
    ...map,
    measures: {
      ...map.measures,
      signs: map.measures.signs.filter((sign) => sign.kind !== "unstable-base"),
      acknowledged: [
        {
          kind: "unstable-base",
          boxes: ["server/store"],
          remedies: ["separate-stable-part"],
          dependents: 3,
          commits: 11,
          reason: "保管庫の形が固まるまでは動く",
          acknowledgedCount: 11,
        },
      ],
      trend: [
        {
          kind: "reason-gap",
          points: [
            { end: "2026-11-28", count: 6 },
            { end: "2026-11-21", count: 8 },
          ],
        },
        { kind: "unstable-base", points: [{ end: "2026-11-28", count: 11 }] },
      ],
    },
  }
}

/** 物差しと兆候の欄を足した `sampleMap()`。循環依存の輪・隠れた結合・知らない種類の兆候を含む。 */
export function sampleMeasuredMap() {
  const remedies = ["split-boundary"]
  return {
    ...sampleMap(),
    measures: {
      window: { days: 30, start: "2026-10-30", end: "2026-11-28", commits: 120, complete: true },
      measured: ["commits", "co-changes"],
      signs: [
        {
          kind: "cycle",
          boxes: ["app/view", "server/store"],
          remedies: ["split-boundary", "invert-dependency"],
          edges: [
            { from: "app/view", to: "server/store", count: 4 },
            { from: "server/store", to: "app/view", count: 1 },
          ],
          commits: 14,
        },
        {
          kind: "hidden-coupling",
          boxes: ["app/ui", "app/view"],
          remedies: ["declare-contract"],
          coChanges: 9,
        },
        {
          kind: "unstable-base",
          boxes: ["server/store"],
          remedies: ["separate-stable-part"],
          dependents: 3,
          commits: 11,
        },
        { kind: "reason-gap", boxes: ["app/view"], remedies: ["link-adr"], commits: 6 },
        { kind: "future-sign", boxes: ["app/ui"], remedies },
      ],
    },
  }
}

export function sampleMap() {
  return {
    version: 1,
    source: { producer: "sample-producer 0.0.1", commit: "0123abc" },
    overview: "架空の小さなリポジトリ。画面と手続きの2つからできていて、外の保管庫とやり取りする。",
    boxes: [
      {
        id: "app",
        title: "アプリ",
        summary: "画面の側",
        purpose: "画面を手続きの実装から隔てる",
        paths: ["src/ui/**", "src/view/**"],
        aliases: ["frontend"],
        place: { column: 0, row: 0 },
        children: [
          {
            id: "app/ui",
            summary: "部品",
            paths: ["src/ui/**"],
            children: [
              { id: "src/ui/part", paths: ["src/ui/part/*"] },
              { id: "src/ui/page", paths: ["src/ui/page/*"] },
            ],
          },
          {
            id: "app/view",
            summary: "表示の判断",
            paths: ["src/view/**"],
            children: [{ id: "src/view/core", paths: ["src/view/core/*"] }],
          },
        ],
      },
      {
        id: "server",
        summary: "手続きの側",
        paths: ["src/server/**"],
        place: { column: 1, row: 0 },
        children: [
          {
            id: "server/store",
            summary: "保管",
            paths: ["src/server/store/**"],
            children: [{ id: "src/server/store", paths: ["src/server/store/*"] }],
          },
        ],
      },
      { id: "vault", summary: "外の保管庫", paths: [], external: true },
    ],
    edges: {
      intended: [
        { from: "app", to: "server", label: "RPC", origin: "rule:app-to-server" },
        { from: "server/store", to: "vault" },
      ],
      actual: [
        { from: "src/ui/page", to: "src/ui/part", count: 3 },
        { from: "src/ui/page", to: "src/view/core", count: 2 },
        { from: "src/view/core", to: "src/server/store", count: 4 },
      ],
    },
    findings: [
      {
        kind: "undeclared-edge",
        severity: "error",
        from: "app/view",
        to: "server/store",
        count: 4,
        sample: { from: "src/view/core/a.ts", to: "src/server/store/b.ts" },
      },
      { kind: "empty-box", severity: "error", box: "app/ui" },
      { kind: "future-kind", severity: "warn", extra: "読み捨てる" },
    ],
    extraField: "読み捨てる",
  }
}
