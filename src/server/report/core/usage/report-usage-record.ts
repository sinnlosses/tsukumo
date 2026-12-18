// `report` の塊の使われ方の記録の行の形。1行 = 描いた `report` 1回。
// 書いてよいのは時刻・セッションID・塊と記法の名前・数だけで、塊の中身・逃げ道の文字は入れない。

import { z } from "zod"

import {
  PLACED_FIGURE_KINDS,
  REPORT_FIGURE_NONE_REASONS,
} from "../../../../shared/report/a2ui-report-catalog.ts"
import { REPORT_ARGUMENT_FIELDS } from "../../../../shared/report/report-argument-size.ts"
import { REPORT_GENRES, reportTaskSchema } from "../../../../shared/report/report-task.ts"
import { toolErrorFieldSchema } from "../../../../shared/report/tool-error-field.ts"
import {
  GATE_REFUSAL_MODES,
  GATE_REFUSAL_ROLES,
  GATE_REFUSAL_SOURCES,
} from "../../../../shared/session/session-event-gate.ts"
import { SPEECH_WORDING_REJECTION_REASONS } from "../../../../shared/session/session-event-speech.ts"
import { REPORT_PATTERNS } from "./report-pattern.ts"

/**
 * 行の形の版。形か数え方を変えたら上げ、古い行と見分ける。
 * 欄を足したら版を上げ、集計は `MIN_FORMAT_VERSION` より古い行を読まない。
 * 集計は版で分母を切らず、欄を記録した行を分母にする。
 */
export const REPORT_USAGE_FORMAT_VERSION = 39 satisfies number

/** どの駆動で起こしたプロセスの行か（版19から）。`fake` は疑似セッションで、集計は既定で除く。 */
const reportUsageDriverSchema = z.enum(["sdk", "fake"])

export type ReportUsageDriver = z.infer<typeof reportUsageDriverSchema>

/** 引数の字数。全体と最上位の欄ごと（版14から）。渡した欄だけを数え、引き継いだ欄は数えない。 */
const argumentCharsSchema = z
  .object({
    total: z.number(),
    fields: z.partialRecord(z.enum(REPORT_ARGUMENT_FIELDS), z.number()).readonly(),
  })
  .readonly()

/** 引き継いだ欄の名前（版16から）。 */
const inheritedFieldsSchema = z.array(z.enum(REPORT_ARGUMENT_FIELDS)).readonly()

/** どの型の渡し方で受けたか（版17から）。旧い渡し方の記録も読めたまま残す。書くのは `a2ui` だけ。 */
const PAST_REPORT_SCHEMA_VARIANTS = ["json-schema", "short-type", "body-fence", "a2ui"] as const

/** 使用量の記録の行へ書く、いまの渡し方。 */
export const REPORT_SCHEMA = "a2ui" as const satisfies (typeof PAST_REPORT_SCHEMA_VARIANTS)[number]

const reportSchemaVariantSchema = z.enum(PAST_REPORT_SCHEMA_VARIANTS)

/** 形の名前（節が表す内容の形）。過去の行が持つ形の名前を読み戻すために残す。 */
export const REPORT_SHAPE_TAGS = [
  "cause",
  "connection",
  "position",
  "state",
  "time",
  "order",
  "quantity",
  "choice",
  "attribute",
  "mapping",
  "comparison",
  "boundary",
  "parallel",
  "single",
] as const

/** 札が許さない塊の組と、その回に出た数（版13から）。 */
const forbiddenShapeBlockUsageSchema = z
  .object({
    shapeTag: z.enum(REPORT_SHAPE_TAGS),
    blockKind: z.enum(["table", "list", "text"]),
    count: z.number(),
  })
  .readonly()

/** 節の札と、札が許さない塊の使われ方（版13から）。 */
const reportShapeTagUsageSchema = z
  .object({
    /** 節の順の札。札を省いた節は `unspecified`。`figure` の図は節に数えない。 */
    sectionShapeTags: z.array(z.enum([...REPORT_SHAPE_TAGS, "unspecified"])).readonly(),
    /** 節の順の、節の中の塊の種類（重複無し）。`sectionShapeTags` と同じ並び（版19から）。 */
    sectionBlockKinds: z.array(z.array(z.string()).readonly()).readonly(),
    /** 札が許さない塊を1つ以上含む節の数。新しい行は常に 0。 */
    forbiddenShapeSectionCount: z.number(),
    /** 札が許さない塊の組ごとの数。0の組は入れない。新しい行は常に空。 */
    forbiddenShapeBlocks: z.array(forbiddenShapeBlockUsageSchema).readonly(),
  })
  .readonly()

export type ReportShapeTagUsage = z.infer<typeof reportShapeTagUsageSchema>

const figureKindFields = { figureKind: z.literal(PLACED_FIGURE_KINDS) }

const noneFigureFields = {
  figureKind: z.literal("none"),
  noneReason: z.enum([...REPORT_FIGURE_NONE_REASONS, "unrecorded"]),
}

/**
 * `figure` の欄の記録（版6から）。`figureKind` は主役の部品の `kind` か `none`、`noneReason` は `none` のときだけ。
 * 中身は持たない。
 */
const reportFigureUsageSchema = z.union([
  z.object(figureKindFields).readonly(),
  z.object(noneFigureFields).readonly(),
])

export type ReportFigureUsage = z.infer<typeof reportFigureUsageSchema>

/** 地の文の述語のうち、熟語の定訳がある和語の動詞の数と、漢語・カタカナ語のサ変の数。 */
const predicateCountsSchema = z
  .object({ wagoVerbCount: z.number(), sahenCount: z.number() })
  .readonly()

export type PredicateCounts = z.infer<typeof predicateCountsSchema>

/** 図の欄を除いた、受け付けた回の欄。 */
const acceptedFields = reportShapeTagUsageSchema.unwrap().extend({
  v: z.literal(REPORT_USAGE_FORMAT_VERSION),
  /** ISO 8601（オフセット付き）。行だけで時刻が決まる。 */
  at: z.string(),
  /** claude 側のセッションID。 */
  sessionId: z.string(),
  /** その回に出た塊の種類（重複無し）。 */
  blockKinds: z.array(z.string()).readonly(),
  /** その回に出た塊の欄（重複無し。版3から。`blockAside` は版12から、`compareRegion` は版25から、`claimsQuestion`・`claimsSource` は版33から）。 */
  blockFields: z.array(z.string()).readonly(),
  /** その回に逃げ道（`markdown` の塊）の外側に出た記法の種類（重複無し）。 */
  notations: z.array(z.string()).readonly(),
  /** その回に逃げ道の HTML の容れ物の中に出た記法の種類（重複無し）。 */
  containedNotations: z.array(z.string()).readonly(),
  /** その回に逃げ道に出た、塊の無い記法の種類（重複無し）。 */
  escapeNotations: z.array(z.string()).readonly(),
  /** その回に出た `list` の `style`（重複無し。版19から）。 */
  listStyles: z.array(z.string()).readonly(),
  /** その回に出た `mermaid` の図の種類（ソースの最初の語。重複無し。`figure` の図を含む。版19から）。 */
  mermaidKinds: z.array(z.string()).readonly(),
  /** その回に使った `a2ui` の部品の名前（重複無し。`a2ui` 以外の渡し方では空。版24から）。 */
  componentNames: z.array(z.string()).readonly(),
  /** その回に置いたつまみの数（版27から。欄の無い行は 0 と読む）。 */
  parameterCount: z.number(),
  /** その回の式を値に持つ props の数（版27から。欄の無い行は 0 と読む）。 */
  expressionPropCount: z.number(),
  /** その回の `Markdown` の部品の中身に出た記法の種類（重複無し。容れ物の内外を問わない。版24から）。 */
  markdownNotationKinds: z.array(z.string()).readonly(),
  /** どの駆動で起こしたプロセスの行か（版19から）。 */
  driver: reportUsageDriverSchema,
  /** 知らない種類で境界で落とした塊と、式を評価できず静的な一覧から外した部品の数。 */
  unknownBlockCount: z.number(),
  /** `body` の型つきフェンスのうち、読めずに素のコードブロックへ落としたものの数（版23から）。 */
  brokenFenceCount: z.number(),
  /** 旧い記録では `files` の塊に `modified` の項目があるか。新規は常に false（版4から）。 */
  hasModifiedFiles: z.boolean(),
  /** `compare` か `image` の塊が1つでもあるか（版4から。版24までは前後の塊だけを数えた別の名前の欄）。 */
  hasComparisonOrImage: z.boolean(),
  /** `task` を渡した最終レポートか（版4から）。 */
  forTask: z.boolean(),
  /** 段1の図（`image`・`mermaid`・`graph`・`svg`。`compare` の側を含む）が1つでもあるか（版5から）。 */
  hasFigure: z.boolean(),
  /** このターンにメインが画像のファイルを `Read` したのに `image` の塊が無いか（版5から）。 */
  readImageWithoutImageBlock: z.boolean(),
  /** `text`・`list`・表のセルに出た強調の対の数の合計（版7から）。 */
  emphasisCount: z.number(),
  /** `graph` のエッジの数の合計（版7から）。 */
  graphEdgeCount: z.number(),
  /** `graph` のエッジのうちラベルの無いものの数の合計（版7から）。 */
  graphUnlabeledEdgeCount: z.number(),
  /** `graph` のノード数。複数あれば最大（版7から）。 */
  graphNodeCount: z.number(),
  /** `checks` に `unverified` の行が1つでもあるか（版8から）。 */
  hasUnverifiedCheck: z.boolean(),
  /** `unverified` の行があり、その全部の `howToVerify` が空でないか（版8から）。 */
  hasHowToVerify: z.boolean(),
  /** `task` の報告の種類。`task` の無いレポートは `none`（版9から）。 */
  taskGenre: z.enum([...REPORT_GENRES, "unspecified", "none"]),
  /** `task` の終わり方。`task` の無いレポートは `none`（版9から）。 */
  taskOutcome: z.enum([...reportTaskSchema.shape.outcome.options, "none"]),
  /** 主役の欄の種類・図を置かない理由・終わり方から導いた報告のパターン（版29から）。 */
  pattern: z.enum(REPORT_PATTERNS),
  /** `favor` が空でないか（版9から）。 */
  hasFavor: z.boolean(),
  /** 本文に出典（URL）か `path:line` があるか、`code` の塊に `path` があるか（版9から）。 */
  hasSourceReference: z.boolean(),
  /** 行が2つ以下の表が1つでもあるか（版10から）。 */
  shortTable: z.boolean(),
  /** `keyFigures` が1つ以上あるか（版20から）。 */
  hasKeyFigures: z.boolean(),
  /** `keyFigures` が無いのに、結論の文にインラインコードの外の数が3つ以上あるか（版20から）。 */
  conclusionNumbersWithoutKeyFigures: z.boolean(),
  /** 引数の字数。全体と最上位の欄ごと（版14から）。渡した欄だけを数え、引き継いだ欄は数えない。 */
  argumentChars: argumentCharsSchema,
  /** 渡さずに、直前に差し戻した呼び出しから引き継いだ欄の名前（版16から）。 */
  inheritedFields: inheritedFieldsSchema,
  /** どの型の渡し方で受けたか（版17から）。 */
  reportSchema: reportSchemaVariantSchema,
  /** 地の文の和語の動詞とサ変の数（版31から）。 */
  predicateCounts: predicateCountsSchema,
  /** 地の文で見つけた語彙表（`PLAIN_WORDS`）の計測の段階の項目名。空でも持つ（版33から）。 */
  measuredWordSpellings: z.array(z.string()).readonly(),
})

/** 受け付けた `report` 1回の記録の行。 */
export const reportUsageRecordSchema = z.discriminatedUnion("figureKind", [
  acceptedFields.extend(figureKindFields).readonly(),
  acceptedFields.extend(noneFigureFields).readonly(),
])

export type ReportUsageRecord = z.infer<typeof reportUsageRecordSchema>

/**
 * 差し戻した `report` 1回の記録の行。受け付けの行と同じファイルに入り、`kind` の有無で見分ける（受け付けの行に `kind` は無い）。
 * 書いてよいのは時刻・セッションID・差し戻しの種類の名前・引数の字数・引き継いだ欄の名前・型の渡し方・言い換え表の綴りだけ。
 * `kind` が `counted` の行は、通した `report` が当たった数えるだけの条の名前を同じ形で持つ（版21から）。差し戻しの集計に混ぜない。
 * 辿れない部品だけが違反で、その部品を捨てて通した `report` の `counted` の行は、`reasons` に `a2ui-unreferenced-dropped` を持つ（版26から。部品の中身・`id` は持たない）。
 * 節の先頭の `memo` の `Note`・`favor` の無い `favorOptions` を補正して通した `report` の `counted` の行は、`reasons` に `memo-without-owner`・`favor-options-without-favor` を持つ。
 * `nextCall` は `rejected` の行だけが持ち、次の呼び出しの結果。次が来ないまま記録を閉じたときは持たない（版22から）。
 */
export const reportRejectionRecordSchema = z
  .object({
    v: z.literal(REPORT_USAGE_FORMAT_VERSION),
    kind: z.enum(["rejected", "counted"]),
    /** ISO 8601（オフセット付き）。 */
    at: z.string(),
    sessionId: z.string(),
    reasons: z.array(z.string()).readonly(),
    /** どの駆動で起こしたプロセスの行か（版19から）。 */
    driver: reportUsageDriverSchema,
    /** 差し戻した呼び出しの引数の字数（版14から）。 */
    argumentChars: argumentCharsSchema,
    /** 差し戻した呼び出しが引き継いだ欄の名前（版16から）。 */
    inheritedFields: inheritedFieldsSchema,
    /** どの型の渡し方で受けたか（版17から）。 */
    reportSchema: reportSchemaVariantSchema,
    /**
     * 同じセッションの次の `report` の呼び出し。`reasons` はその呼び出しが差し戻された理由で、受け付けなら空。
     * `chars` はその引数の字数の合計。
     */
    nextCall: z
      .object({ reasons: z.array(z.string()).readonly(), chars: z.number() })
      .readonly()
      .optional(),
    /** 形の検査で落ちた欄の名前と code。`tool-error` の `rejected` の行で、取れたときだけ持つ（版は上げない）。 */
    toolErrorFields: z.array(toolErrorFieldSchema).readonly().optional(),
    /** 理由に `plain-word` が入る行で、見つけた語彙表（`PLAIN_WORDS`）の差し戻しの段階の綴り。空なら持たない（版31から）。 */
    plainWordSpellings: z.array(z.string()).readonly().optional(),
  })
  .readonly()

export type ReportRejectionRecord = z.infer<typeof reportRejectionRecordSchema>

/**
 * 受け付けた `report` の直後の依頼1件の記録の行。同じファイルに入り、`kind` が `followed`。
 * 持つのは依頼が聞き直しの語句で始まるかの真偽だけで、依頼の本文・抜粋は入れない。
 * 直前の受け付けの行とは、同じ `sessionId` で `at` が直前のものとして引き当てる。
 */
export const reportFollowUpRecordSchema = z
  .object({
    v: z.literal(REPORT_USAGE_FORMAT_VERSION),
    kind: z.literal("followed"),
    /** ISO 8601（オフセット付き）。 */
    at: z.string(),
    sessionId: z.string(),
    driver: reportUsageDriverSchema,
    restated: z.boolean(),
  })
  .readonly()

/**
 * 語彙で差し戻したメインの `speak` 1回の記録の行（版32から）。同じファイルに入り、`kind` が `speech-rejected`。
 * 書いてよいのは時刻・セッションID・理由の名前・言い換え表の綴りだけで、セリフの文面は入れない。
 */
export const speechRejectionRecordSchema = z
  .object({
    v: z.literal(REPORT_USAGE_FORMAT_VERSION),
    kind: z.literal("speech-rejected"),
    /** ISO 8601（オフセット付き）。 */
    at: z.string(),
    sessionId: z.string(),
    driver: reportUsageDriverSchema,
    reason: z.enum(SPEECH_WORDING_REJECTION_REASONS),
    /** `reason` が `plain-word` の行で、見つけた語彙表（`PLAIN_WORDS`）の差し戻しの段階の綴り。空なら持たない。 */
    plainWordSpellings: z.array(z.string()).readonly().optional(),
  })
  .readonly()

export type SpeechRejectionRecord = z.infer<typeof speechRejectionRecordSchema>

/**
 * 通したメインの `speak` で語彙表の計測の段階の語を見つけた1回の記録の行（版33から）。同じファイルに入り、`kind` が `speech-counted`。
 * 書いてよいのは時刻・セッションID・計測の段階の項目名だけで、セリフの文面は入れない。
 */
export const speechCountRecordSchema = z
  .object({
    v: z.literal(REPORT_USAGE_FORMAT_VERSION),
    kind: z.literal("speech-counted"),
    /** ISO 8601（オフセット付き）。 */
    at: z.string(),
    sessionId: z.string(),
    driver: reportUsageDriverSchema,
    measuredWordSpellings: z.array(z.string()).readonly(),
  })
  .readonly()

/**
 * 関所の差し戻し・拒否・上限で通した1回の記録の行（版39から）。同じファイルに入り、`kind` が `gate-refused`。
 * 書いてよいのは時刻・セッションID・関所・理由の名前・呼び手・種類だけで、本文・コマンド・セリフの文面は入れない。
 */
export const gateRefusalRecordSchema = z
  .object({
    v: z.literal(REPORT_USAGE_FORMAT_VERSION),
    kind: z.literal("gate-refused"),
    /** ISO 8601（オフセット付き）。 */
    at: z.string(),
    sessionId: z.string(),
    driver: reportUsageDriverSchema,
    source: z.enum(GATE_REFUSAL_SOURCES),
    reason: z.string(),
    role: z.enum(GATE_REFUSAL_ROLES),
    mode: z.enum(GATE_REFUSAL_MODES),
  })
  .readonly()
