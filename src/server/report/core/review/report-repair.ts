// 段 `count` の条のうち、描く側で直せるものを直してから描く。
// 当たりの判定は塊の形の検査の述語を使い、直すのは書き手が書いたままの部品。

import { isPlainObject, omit } from "remeda"

import {
  type A2uiWrittenComponent,
  a2uiWrittenComponentSchema,
} from "../../../../shared/report/a2ui-report-catalog.ts"
import {
  type KeyFigures,
  keyFiguresSchema,
} from "../../../../shared/report/report-block-comparison.ts"
import { citableFieldPaths, withoutCiteMarks } from "../../../../shared/report/report-citation.ts"
import { drawnLeaves, reportOutline } from "../../../../shared/report/report-outline.ts"
import type { ReportOutlineLeaf } from "../../../../shared/report/report-outline.ts"
import { staticReportComponents } from "../../../../shared/report/report-static-component-list.ts"
import type { ReportCalledEvent } from "../../../../shared/session/session-event.ts"
import {
  ANNOTATABLE_CHART_KINDS,
  hasBadChartAnnotation,
  hasBadChartTones,
  hasBadRegion,
  isVerdictOrdered,
  VERDICT_ORDER,
} from "../rules/block/shape.ts"
import { detectCitationViolations } from "../rules/citation.ts"
import type { ReportRejectionReason } from "../rules/rejection-mode.ts"
import { detectTermNoteViolations } from "../rules/term-note.ts"

type WrittenOf<Name extends string> = Extract<A2uiWrittenComponent, { component: Name }>

type Region = { left: number; top: number; width: number; height: number }

/**
 * `reasons`（通した呼び出しで数えた条）に入っている条だけを直した `report` を返す。直すものが無ければ `report` そのもの。
 * 直すのは、範囲外の `region`・注記・基準線・色、並びの崩れた `Options`、本文に無い用語の注、引かれない出典、置けない欄の出典の印。
 * 置けない欄の印を先に外し、そのあとの本文で用語と出典を数える。
 */
export function repairedReport(
  report: ReportCalledEvent,
  reasons: readonly ReportRejectionReason[],
): ReportCalledEvent {
  const wanted: ReadonlySet<string> = new Set(reasons)
  const unmarked = wanted.has("misplaced-cite") ? withoutMisplacedCites(report) : report
  return repairedRoot(repairedBlocks(unmarked, wanted), wanted)
}

function repairedBlocks(report: ReportCalledEvent, wanted: ReadonlySet<string>): ReportCalledEvent {
  if (!BLOCK_REPAIR_REASONS.some((reason) => wanted.has(reason))) {
    return report
  }
  const leaves = new Map(
    drawnLeaves(reportOutline(staticReportComponents(report.components).components)).map((leaf) => [
      leaf.id,
      leaf,
    ]),
  )
  return {
    ...report,
    components: report.components.map((part) => {
      const leaf = leaves.get(part.id)
      return leaf === undefined ? part : repairedBlock(part, leaf, wanted)
    }),
  }
}

const BLOCK_REPAIR_REASONS = [
  "region-range",
  "chart-annotation-range",
  "chart-tone-range",
  "unordered-options",
] as const satisfies readonly ReportRejectionReason[]

function repairedBlock(
  part: A2uiWrittenComponent,
  leaf: ReportOutlineLeaf,
  reasons: ReadonlySet<string>,
): A2uiWrittenComponent {
  switch (part.component) {
    case "Compare":
      return reasons.has("region-range") && hasBadRegion(leaf)
        ? { ...part, sides: part.sides.map(clampedSide) }
        : part
    case "Options":
      return reasons.has("unordered-options") &&
        leaf.component === "Options" &&
        !isVerdictOrdered(leaf)
        ? {
            ...part,
            items: part.items.toSorted(
              (a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict],
            ),
          }
        : part
    case "Chart":
      return leaf.component === "Chart" ? repairedChart(part, leaf, reasons) : part
    default:
      return part
  }
}

function clampedSide(side: WrittenOf<"Compare">["sides"][number]): typeof side {
  if (side.kind !== "image" || side.region === undefined) {
    return side
  }
  const region = clampedRegion(side.region)
  return region === undefined ? omit(side, ["region"]) : { ...side, region }
}

/** 画像の中へ切り詰める。幅か高さが残らなければ `undefined`。 */
function clampedRegion(region: Region): Region | undefined {
  const left = Math.min(Math.max(region.left, 0), 100)
  const top = Math.min(Math.max(region.top, 0), 100)
  const width = Math.min(region.width, 100 - left)
  const height = Math.min(region.height, 100 - top)
  return width > 0 && height > 0 ? { left, top, width, height } : undefined
}

function repairedChart(
  part: WrittenOf<"Chart">,
  leaf: Extract<ReportOutlineLeaf, { component: "Chart" }>,
  reasons: ReadonlySet<string>,
): WrittenOf<"Chart"> {
  const annotated =
    reasons.has("chart-annotation-range") && hasBadChartAnnotation(leaf)
      ? withoutBadAnnotations(part, leaf)
      : part
  return reasons.has("chart-tone-range") && hasBadChartTones(leaf)
    ? omit(annotated, ["tones"])
    : annotated
}

function withoutBadAnnotations(
  part: WrittenOf<"Chart">,
  leaf: Extract<ReportOutlineLeaf, { component: "Chart" }>,
): WrittenOf<"Chart"> {
  const references =
    leaf.chartKind === "line" || leaf.chartKind === "bar" ? (part.references ?? []) : []
  const seriesNames = (leaf.chartKind === "share" ? leaf.series.slice(0, 1) : leaf.series).map(
    (series) => series.name,
  )
  const annotations = ANNOTATABLE_CHART_KINDS.includes(leaf.chartKind)
    ? (part.annotations ?? []).filter(
        (annotation) =>
          seriesNames.includes(annotation.label) && annotation.index < leaf.labels.length,
      )
    : []
  return {
    ...omit(part, ["references", "annotations"]),
    ...(references.length === 0 ? {} : { references }),
    ...(annotations.length === 0 ? {} : { annotations }),
  }
}

/** 根の `terms`・`sources` から、本文に無い用語と引かれない出典を外す。 */
function repairedRoot(report: ReportCalledEvent, wanted: ReadonlySet<string>): ReportCalledEvent {
  const repairsTerms = wanted.has("absent-term")
  const repairsSources = wanted.has("uncited-source")
  if (!repairsTerms && !repairsSources) {
    return report
  }
  const components = staticReportComponents(report.components).components
  const outline = reportOutline(components)
  const absentTerms = repairsTerms
    ? detectTermNoteViolations({ components }, outline).flatMap((violation) =>
        violation.kind === "absent-term" ? violation.terms : [],
      )
    : []
  const uncitedIds = repairsSources
    ? detectCitationViolations({ ...report, components }, outline).flatMap((violation) =>
        violation.kind === "uncited-source" ? violation.ids : [],
      )
    : []
  return {
    ...report,
    components: report.components.map((part) => {
      if (part.component !== "Report") {
        return part
      }
      const terms = part.terms?.filter((entry) => !absentTerms.includes(entry.term))
      const sources = part.sources?.filter((source) => !uncitedIds.includes(source.id))
      return {
        ...omit(part, ["terms", "sources"]),
        ...(terms === undefined || terms.length === 0 ? {} : { terms }),
        ...(sources === undefined || sources.length === 0 ? {} : { sources }),
      }
    }),
  }
}

/** 置けない欄（結論・要点の数・お願い・検証の行・`cite` を読まない部品の欄）にある `cite` の印を外す。 */
function withoutMisplacedCites(report: ReportCalledEvent): ReportCalledEvent {
  return {
    ...report,
    conclusion: withoutCiteMarks(report.conclusion),
    conclusionFirstSentence: withoutCiteMarks(report.conclusionFirstSentence),
    favor: withoutCiteMarks(report.favor),
    keyFigures: keyFiguresOr(strippedCites(report.keyFigures, [], ""), report.keyFigures),
    checks: report.checks.map((check) => ({
      ...check,
      label: withoutCiteMarks(check.label),
      figure: withoutCiteMarks(check.figure),
      detail: withoutCiteMarks(check.detail),
      howToVerify: withoutCiteMarks(check.howToVerify),
    })),
    components: report.components.map(withoutMisplacedCitesIn),
  }
}

function withoutMisplacedCitesIn(part: A2uiWrittenComponent): A2uiWrittenComponent {
  return writtenComponentOr(strippedCites(part, citableFieldPaths(part.component), ""), part)
}

/** 印を外した部品を、部品の形へ読み戻す。読めなければ外す前の部品を使う。 */
function writtenComponentOr(value: unknown, fallback: A2uiWrittenComponent): A2uiWrittenComponent {
  const parsed = a2uiWrittenComponentSchema.safeParse(value)
  return parsed.success ? parsed.data : fallback
}

function keyFiguresOr(value: unknown, fallback: KeyFigures): KeyFigures {
  const parsed = keyFiguresSchema.safeParse(value)
  return parsed.success ? parsed.data : fallback
}

/** 文字を深く辿って `cite` の印を外す。`protectedPaths`（または、その下）に当たる欄は手を付けない。 */
function strippedCites(value: unknown, protectedPaths: readonly string[], path: string): unknown {
  if (typeof value === "string") {
    return withoutCiteMarks(value)
  }
  if (Array.isArray(value)) {
    return value.map((item) => strippedCites(item, protectedPaths, path))
  }
  if (!isPlainObject(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      const next = path === "" ? key : `${path}.${key}`
      const kept = protectedPaths.some((own) => next === own || next.startsWith(`${own}.`))
      return [key, kept ? child : strippedCites(child, protectedPaths, next)]
    }),
  )
}
