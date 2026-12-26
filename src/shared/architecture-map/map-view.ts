// 画面が引く地図の1枚の図（縮尺1つ、またはフォーカスした箱1つ）の形。
// 箱とエッジは図の段に束ね済みで、画面は束ね方を知らない。配置（`place` が全部そろわないときの列と行）は画面が決める。

import { z } from "zod"

import {
  knownFindingSchemas,
  MAP_UNREADABLE_REASONS,
  mapLaneKindSchema,
  mapLevelSchema,
  mapAcknowledgedSchema,
  mapLinksSchema,
  mapPlaceSchema,
  mapSignSchema,
  mapSourceSchema,
  mapTrendSchema,
  severitySchema,
} from "./architecture-map.ts"

/** 画面へ渡すずれ。知らない種類は名前（`name`）だけを持つ。 */
const mapFindingSchema = z.discriminatedUnion("kind", [
  ...knownFindingSchemas,
  z.object({ kind: z.literal("unknown"), name: z.string(), severity: severitySchema }),
])

/** 箱を赤で描くずれの種類。 */
const mapBoxProblemSchema = z.enum(["empty-box", "missing-link", "undeclared-edge"])

/** 説明の枠に出す ADR の1行。`number` は4桁の番号、`title` は見出しから作った題（読めなければ `path`）。 */
const mapViewAdrSchema = z.object({
  path: z.string(),
  number: z.string().optional(),
  title: z.string(),
})

const mapViewBoxSchema = z.object({
  id: z.string(),
  /** 表示名。地図のファイルに無ければ `id`。 */
  title: z.string(),
  summary: z.string().optional(),
  purpose: z.string().optional(),
  overview: z.string().optional(),
  level: mapLevelSchema,
  /** リポジトリの外の相手の箱。 */
  external: z.boolean(),
  /** 子を持つ（押すとフォーカスした図へ潜れる）。 */
  hasChildren: z.boolean(),
  /** 子の箱の数。外の世界の箱と、前のレポートの図には無い。 */
  childCount: z.number().int().min(0).optional(),
  /** 配置先（ファイルの glob）。外の世界の箱は空。 */
  paths: z.array(z.string()).readonly(),
  /** paths を、ほかのモジュールと重ならないディレクトリの再帰の glob に畳んだもの。前のレポートの図には無い。 */
  foldedPaths: z.array(z.string()).readonly().optional(),
  place: mapPlaceSchema.optional(),
  /** 箱の大の祖先が属する区画の `id`。区画の無い地図では無い。 */
  lane: z.string().optional(),
  links: mapLinksSchema.optional(),
  /** `links.adr` の各ファイルから読んだ番号と題。前のレポートの図には無い。 */
  adrs: z.array(mapViewAdrSchema).readonly().optional(),
  /** 読み始めるファイル。paths に当たるものだけ。欄の無い箱と前のレポートの図には無い。 */
  entrypoints: z.array(z.string()).readonly().optional(),
  /** git の管理下のファイルのうち paths の glob に当たる数。数えられなかった回と外の世界の箱、前のレポートの図には無い。 */
  fileCount: z.number().int().min(0).optional(),
  /** 直近 30 日に paths に当たる commit の数と最終の日。数えられなかった回と外の世界の箱、前のレポートの図には無い。 */
  changeFrequency: z
    .object({ commitCount: z.number().int().min(0), lastChangedOn: z.string().optional() })
    .optional(),
  problems: z.array(mapBoxProblemSchema).readonly(),
  /** そのモジュールか子孫に掛かる兆候の件数。物差しの欄が無い地図には無い。 */
  signCount: z
    .object({
      total: z.number().int().min(0),
      byKind: z.record(z.string(), z.number().int().min(1)).readonly(),
    })
    .optional(),
  /** 場所が中の段のモジュールの兆候（元の ID のまま）。 */
  signs: z.array(mapSignSchema).readonly().optional(),
  /** 場所が中の段のモジュールの承知した兆候。件数には数えない。 */
  acknowledged: z.array(mapAcknowledgedSchema).readonly().optional(),
  /** 隠れた結合の相手（図の段の祖先）と一緒に変わった回数。 */
  couplings: z
    .array(z.object({ box: z.string(), coChanges: z.number().int().min(0) }))
    .readonly()
    .optional(),
})

const mapViewLaneSchema = z.object({
  id: z.string(),
  /** 表示名。地図のファイルに無ければ `id`。 */
  title: z.string(),
  kind: mapLaneKindSchema,
})

export const mapViewSchema = z.object({
  /** 図に描く箱の縮尺。 */
  level: mapLevelSchema,
  /** 区画の並び。区画の無い地図（と前のレポートの図）では無い。 */
  lanes: z.array(mapViewLaneSchema).readonly().optional(),
  /** フォーカスした箱。無ければ、その縮尺の全体の図。 */
  focus: z
    .object({
      id: z.string(),
      title: z.string(),
      summary: z.string().optional(),
      level: mapLevelSchema,
      lane: z.string().optional(),
    })
    .optional(),
  boxes: z.array(mapViewBoxSchema).readonly(),
  /** 実際のエッジを図の段に束ねたもの。`count` は import の本数の合計。 */
  edges: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        count: z.number().int().min(1),
        undeclared: z.boolean(),
      }),
    )
    .readonly(),
  /** 意図したエッジを図の段に置き換えたもの。 */
  intendedEdges: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        label: z.string().optional(),
        origin: z.string().optional(),
        reason: z.string().optional(),
        /** 理由を持つエッジの、図の段に置き換える前の両端。 */
        source: z.object({ from: z.string(), to: z.string() }).optional(),
      }),
    )
    .readonly(),
  /** 図の中の同じ箱に閉じた import の本数の合計。 */
  closedCount: z.number().int().min(0),
  findings: z.array(mapFindingSchema).readonly(),
  /** 物差しの欄がある地図にだけ付く。`complete` が false なら履歴が集計期間まで遡れていない。 */
  measures: z
    .object({
      complete: z.boolean(),
      /** 成果の件数を数えた記録の始まり。成果の物差しが出ているときだけ付く。 */
      outcomeSince: z.string().optional(),
      /** 兆候を種類ごとに数えた全体の件数。組の兆候も1件と数える。 */
      signCountByKind: z.record(z.string(), z.number().int().min(1)).readonly(),
      /** 種類ごとの件数の推移（承知した兆候も含む地図全体の件数）。欄の無い地図には無い。 */
      trend: mapTrendSchema.optional(),
    })
    .optional(),
  /** 循環依存の輪のエッジを図の段の祖先に置き換えたもの。両端が同じになったものは含まない。 */
  cycleEdges: z
    .array(z.object({ from: z.string(), to: z.string(), count: z.number().int().min(1) }))
    .readonly()
    .optional(),
})

/** 地図を引く選び方。縮尺で全体を引くか、箱を指してその子の図を引く（箱は ID か別名）。 */
export const mapSelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("level"), level: mapLevelSchema }),
  z.object({ kind: z.literal("focus"), box: z.string() }),
])

/** 図が引けたとき。`overview` は縮尺が大の全体の図だけに付く。 */
const mapReadySchema = z.object({
  kind: z.literal("ready"),
  source: mapSourceSchema,
  overview: z.string().optional(),
  view: mapViewSchema,
})

/**
 * 地図を引いた結果。
 * 地図のファイルが無いときは `absent`、読めないときは理由つきの `unreadable`（壊れている・知らない版・大きすぎる）、
 * 指した箱が無い・子を持たないときは `unfocusable`。
 */
export const mapViewResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("absent") }),
  z.object({ kind: z.literal("unreadable"), reason: z.enum(MAP_UNREADABLE_REASONS) }),
  z.object({ kind: z.literal("unfocusable"), reason: z.enum(["unknown-box", "no-children"]) }),
  mapReadySchema,
])

const mapBoxIndexEntrySchema = z.object({
  id: z.string(),
  title: z.string(),
  level: mapLevelSchema,
  summary: z.string().optional(),
  /** 親の箱の ID。大の箱は持たない。 */
  parent: z.string().optional(),
  /** 古い ID。大・中の箱だけが持つ。 */
  aliases: z.array(z.string()).readonly(),
})

/** 地図の全部の箱（大・中・小）の索引。本文とセリフの印の ID を箱に解く。 */
export const mapBoxIndexResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("absent") }),
  z.object({ kind: z.literal("unreadable"), reason: z.enum(MAP_UNREADABLE_REASONS) }),
  z.object({ kind: z.literal("ready"), boxes: z.array(mapBoxIndexEntrySchema).readonly() }),
])

export type MapBoxIndexResponse = z.infer<typeof mapBoxIndexResponseSchema>
export type MapBoxIndexEntry = z.infer<typeof mapBoxIndexEntrySchema>
export type MapViewResponse = z.infer<typeof mapViewResponseSchema>
export type MapView = z.infer<typeof mapViewSchema>
export type MapViewLane = z.infer<typeof mapViewLaneSchema>
export type MapViewAdr = z.infer<typeof mapViewAdrSchema>
export type MapViewBox = z.infer<typeof mapViewBoxSchema>
export type MapSelection = z.infer<typeof mapSelectionSchema>
export type MapReady = z.infer<typeof mapReadySchema>
