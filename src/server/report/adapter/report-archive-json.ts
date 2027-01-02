// 保存した最終レポート1件の `report.json` の形（ADR 0180「論点 1」）。形を変えて古い1件が読めなくなるなら版 `v` を上げる。

import { omit } from "remeda"
import { z } from "zod"

import { mapViewSchema } from "../../../shared/architecture-map/map-view.ts"
import { characterPackNameSchema } from "../../../shared/character-pack/character-pack-name.ts"
import { EXPRESSIONS } from "../../../shared/character-pack/expression.ts"
import type { A2uiWrittenComponent } from "../../../shared/report/a2ui-report-catalog.ts"
import { parseKeyFigures } from "../../../shared/report/report-block-comparison.ts"
import type { ReportChangeSummary } from "../../../shared/report/report-change-summary.ts"
import type { ReportCheckRun } from "../../../shared/report/report-check-view.ts"
import { parseReportChecks } from "../../../shared/report/report-check.ts"
import type { UnshelvedImage } from "../../../shared/report/report-image.ts"
import type { ReportMap } from "../../../shared/report/report-map.ts"
import { parseReportTask } from "../../../shared/report/report-task.ts"
import type { ReportVerification } from "../../../shared/report/report-verification.ts"
import type { PhaseTimeRow } from "../../../shared/session/phase-duration.ts"
import type {
  ArchivedReport,
  ArchivedReportHead,
  ArchivedReportImage,
  ReportArchiveEntry,
  ReportArchiveId,
} from "../../../shared/session/report-archive.ts"
import { sessionIdSchema } from "../../../shared/session/session-id.ts"
import type { MeasuredTime } from "../../../shared/utils/elapsed-time.ts"
import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import { isoWithOffset } from "../../adapter/local-time.ts"
import { a2uiReportInput } from "../core/body/a2ui-report-message.ts"

const STORED_REPORT_VERSION = 1

/** 1件を `report.json` の字にする。欄を1つずつ選んで書き、受けた値を丸ごと書き出さない。 */
export function storedReportText(entry: ReportArchiveEntry): string {
  const { content, timing, closing } = entry
  return JSON.stringify({
    v: STORED_REPORT_VERSION,
    at: isoWithOffset(entry.at),
    sessionId: entry.sessionId,
    project: entry.project,
    taskIds: entry.taskIds,
    task: {
      id: entry.task.id,
      name: entry.task.name,
      outcome: entry.task.outcome,
      genre: entry.task.genre,
    },
    conclusion: entry.conclusion,
    keyFigures: content.keyFigures,
    favor: content.favor,
    checks: content.checks,
    components: content.components.map(withoutTurnTitle),
    changeSummary: content.changeSummary,
    verification: content.verification,
    map: content.map,
    phaseTimes: timing.phaseTimes,
    checkRuns: timing.checkRuns,
    images: entry.images,
    unshelvedImages: content.unshelvedImages,
    ...(closing.kind === "none"
      ? {}
      : {
          closing: { pack: closing.pack, text: closing.text, expression: closing.expression },
        }),
  })
}

/** 一覧に出す欄だけを読む。{@link readStoredReport} が読めない1件は、こちらも undefined。 */
export function readStoredReportHead(
  id: ReportArchiveId,
  text: string,
): ArchivedReportHead | undefined {
  const stored = parseStoredReport(text)
  return stored === undefined ? undefined : headOf(id, stored)
}

/** 1件を読む。部品は1つずつ今のカタログで確かめて通ったものだけを、地図は今の形に合うときだけを返す。 */
export function readStoredReport(id: ReportArchiveId, text: string): ArchivedReport | undefined {
  const stored = parseStoredReport(text)
  if (stored === undefined) {
    return undefined
  }
  const { components, droppedCount } = a2uiReportInput(stored.components)
  const map = reportMapSchema.safeParse(stored.map)
  const { closing } = stored
  return {
    ...headOf(id, stored),
    content: {
      keyFigures: parseKeyFigures(stored.keyFigures),
      favor: stored.favor,
      checks: parseReportChecks(stored.checks),
      components,
      changeSummary: stored.changeSummary,
      verification: stored.verification,
      ...(map.success ? { map: map.data } : {}),
      unshelvedImages: stored.unshelvedImages,
    },
    timing: { phaseTimes: stored.phaseTimes, checkRuns: stored.checkRuns },
    images: stored.images,
    closing: closing === undefined ? { kind: "none" } : { kind: "speech", ...closing },
    droppedCount,
  }
}

/** 根の `Report` が持つやり取りの題は保存しない（ADR 0199「論点 1」）。 */
function withoutTurnTitle(component: A2uiWrittenComponent) {
  return component.component === "Report" ? omit(component, ["turnTitle"]) : component
}

type StoredReport = z.infer<typeof storedReportSchema> & Pick<ArchivedReportHead, "task">

function parseStoredReport(text: string): StoredReport | undefined {
  const stored = parseJsonWith(storedReportSchema, text)
  const task = parseReportTask(stored?.task)
  return stored === undefined || task.kind === "none" ? undefined : { ...stored, task }
}

function headOf(id: ReportArchiveId, stored: StoredReport): ArchivedReportHead {
  return {
    id,
    at: Temporal.Instant.from(stored.at).epochMilliseconds,
    sessionId: stored.sessionId,
    project: stored.project,
    task: stored.task,
    taskIds: stored.taskIds,
    conclusion: stored.conclusion,
  }
}

const measuredTimeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("known"), milliseconds: z.number() }),
  z.object({ kind: z.literal("unknown") }),
]) satisfies z.ZodType<MeasuredTime>

const phaseAbsenceSchema = z.enum(["none", "not-started", "skipped"])

const phaseDurationSchema = z.object({
  label: z.string(),
  start: measuredTimeSchema,
  duration: measuredTimeSchema,
  absence: phaseAbsenceSchema,
})

const phaseTimeRowSchema = z.discriminatedUnion("kind", [
  phaseDurationSchema.extend({ kind: z.literal("phase") }),
  z.object({
    kind: z.literal("parallel"),
    label: z.string(),
    start: measuredTimeSchema,
    wall: measuredTimeSchema,
    absence: phaseAbsenceSchema,
    phases: z.array(phaseDurationSchema),
  }),
]) satisfies z.ZodType<PhaseTimeRow>

const changeSummarySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("counted"),
    changed: z.array(
      z.object({ path: z.string(), change: z.enum(["added", "modified", "deleted"]) }),
    ),
    files: z.number(),
    added: z.number(),
    removed: z.number(),
    mixed: z.boolean(),
  }),
]) satisfies z.ZodType<ReportChangeSummary>

const verificationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("checked"),
    stages: z.array(
      z.object({
        name: z.string(),
        result: z.enum(["passed", "carried", "failed"]),
        count: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("counted"), tests: z.number() }),
          z.object({ kind: z.literal("none") }),
        ]),
      }),
    ),
  }),
]) satisfies z.ZodType<ReportVerification>

const reportMapSchema = z.object({
  view: mapViewSchema,
  files: z.array(z.object({ path: z.string(), boxes: z.array(z.string()) })),
  middles: z.array(z.object({ id: z.string(), title: z.string() })),
  drift: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      sample: z.object({ from: z.string(), to: z.string() }),
    }),
  ),
}) satisfies z.ZodType<ReportMap>

/** `unknown` の欄は、transcript からの復元と同じ読み手（`parse…` と `a2uiReportInput`）か、欄だけを落とす読み方で開く。 */
const storedReportSchema = z.object({
  v: z.literal(STORED_REPORT_VERSION),
  at: z.iso.datetime({ offset: true }),
  sessionId: sessionIdSchema,
  project: z.string(),
  taskIds: z.tuple([z.string()], z.string()),
  task: z.unknown(),
  conclusion: z.string(),
  keyFigures: z.unknown(),
  favor: z.string(),
  checks: z.unknown(),
  components: z.array(z.unknown()),
  changeSummary: changeSummarySchema,
  verification: verificationSchema,
  map: z.unknown().optional(),
  phaseTimes: z.array(phaseTimeRowSchema),
  checkRuns: z.array(
    z.object({
      runs: z.number(),
      duration: measuredTimeSchema,
    }) satisfies z.ZodType<ReportCheckRun>,
  ),
  images: z.array(
    z.object({
      path: z.string(),
      file: z.string(),
      width: z.number(),
      height: z.number(),
    }) satisfies z.ZodType<ArchivedReportImage>,
  ),
  unshelvedImages: z.array(
    z.object({
      path: z.string(),
      cause: z.enum(["missing", "unreadable", "released"]),
    }) satisfies z.ZodType<UnshelvedImage>,
  ),
  closing: z
    .object({
      pack: characterPackNameSchema,
      text: z.string(),
      expression: z.enum(EXPRESSIONS),
    })
    .optional(),
})
