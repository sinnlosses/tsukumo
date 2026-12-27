// 握りつぶしていた失敗の足跡（`swallowed-failure`）の形。`error.name` と `code` は決まった語に写し、
// `message` は持たない。

import { z } from "zod"

/** 失敗が起きた場所。機能ごとの語を1つの表で持ち、型と判定（{@link isSwallowedFailurePlace}）を両方そこから作る。 */
const SWALLOWED_FAILURE_PLACES = {
  session: [
    "restart",
    "session-add",
    "session-registry-write",
    "session-restoration",
    "read-context-usage",
    "context-usage-threw",
    "context-usage-unreadable",
    "read-plan-usage",
    "plan-usage-threw",
    "plan-usage-unreadable",
    "read-session-digest",
    "restore-events",
    "event-handler",
    "session-claim",
    "session-pin",
    "session-title",
    "ask-guard-failed",
    "ask-guard-timed-out",
    "ask-guard-not-started",
    "ask-guard-unreadable",
    "lap-hook-failed",
    "lap-hook-timed-out",
    "lap-hook-not-started",
    "handback-head-mismatch",
    "implementer-stop-unreported",
  ],
  "view-server": [
    "socket-message",
    "socket-connection",
    "http-server-error",
    "instance-location-write",
  ],
  chat: [
    "consolidation-aborted",
    "consolidation-threw",
    "consolidation-unreadable-result",
    "consolidation-shape-structure",
    "consolidation-shape-topics",
    "consolidation-result-error-during-execution",
    "consolidation-result-error-max-turns",
    "consolidation-result-error-max-budget-usd",
    "consolidation-result-error-max-structured-output-retries",
    "consolidation-result-other",
    "consolidation-synopsis-empty",
    "consolidation-synopsis-too-long",
    "consolidation-synopsis-reserved-tag",
    "consolidation-synopsis-shrunk",
    "consolidation-synopsis-shrink-waived",
    "consolidation-backed-off",
    "consolidation-halted",
    "consolidation-summary-write",
    "persona-remember",
    "persona-forget",
    "archive-image-write",
    "archive-image-prune",
  ],
  recommendation: [
    "recommend-aborted",
    "recommend-failed",
    "welcome-greeting-failed",
    "welcome-greeting-rejected",
    "welcome-greeting-timed-out",
    "welcome-reactions-failed",
    "welcome-reactions-rejected",
    "welcome-reactions-timed-out",
  ],
  repository: [
    "task-summary-poll",
    "list-files",
    "read-file-excerpt",
    "read-code-block-start",
    "read-intake-request",
    "refresh-tasks",
  ],
  achievement: [
    "read-day",
    "read-calendar",
    "read-diary-index",
    "read-done-today",
    "write-diary-reply",
  ],
  "architecture-map": ["read-view", "read-boxes", "read-changes", "mark-viewed"],
  "auto-memory": ["read-directory"],
  "character-pack": ["generation-failed"],
  report: ["archive-write"],
  process: ["unhandled-rejection", "uncaught-exception"],
} as const satisfies Record<string, readonly string[]>

type SwallowedFailureFeature = keyof typeof SWALLOWED_FAILURE_PLACES

/** 失敗が起きた場所。 */
export type SwallowedFailurePlace = {
  readonly [F in SwallowedFailureFeature]: {
    readonly feature: F
    readonly place: (typeof SWALLOWED_FAILURE_PLACES)[F][number]
  }
}[SwallowedFailureFeature]

const SWALLOWED_FAILURE_PLACE_KEYS = new Set(
  Object.entries(SWALLOWED_FAILURE_PLACES).flatMap(([feature, places]) =>
    places.map((place) => `${feature}:${place}`),
  ),
)

const KNOWN_ERROR_NAMES = {
  Error: true,
  TypeError: true,
  RangeError: true,
  SyntaxError: true,
  ReferenceError: true,
  AbortError: true,
} satisfies Record<string, true>

/** 握りつぶした失敗の `error.name` を写した形。知らない名前は `"other"`。 */
export type DiagnosedErrorName = keyof typeof KNOWN_ERROR_NAMES | "other"

const KNOWN_ERROR_CODES = {
  ENOENT: true,
  EACCES: true,
  EPERM: true,
  ECONNRESET: true,
  ETIMEDOUT: true,
  EADDRINUSE: true,
  WS_ERR_UNSUPPORTED_MESSAGE_LENGTH: true,
} satisfies Record<string, true>

/** 握りつぶした失敗の `error.code`（Node の `ErrnoException` など）を写した形。無ければ `"none"`、知らない値は `"other"`。 */
export type DiagnosedErrorCode = "none" | keyof typeof KNOWN_ERROR_CODES | "other"

export const swallowedFailureFootprintSchema = z.object({
  flow: z.literal("swallowed-failure"),
  /** 畳んだ時刻（エポックミリ秒）。 */
  at: z.number(),
  place: z.custom<SwallowedFailurePlace>(isSwallowedFailurePlace),
  errorName: z.custom<DiagnosedErrorName>(isDiagnosedErrorName),
  errorCode: z.custom<DiagnosedErrorCode>(isDiagnosedErrorCode),
})

/** 握りつぶしていた失敗を1件畳んだこと。場所の名前と `error.name`・`code` だけを持つ。 */
export type SwallowedFailureFootprint = Readonly<z.infer<typeof swallowedFailureFootprintSchema>>

/** 握りつぶした失敗1件を足跡にする。`error.message` は読まない。 */
export function swallowedFailureFootprint(
  at: number,
  place: SwallowedFailurePlace,
  error: unknown,
): SwallowedFailureFootprint {
  return {
    flow: "swallowed-failure",
    at,
    place,
    errorName: nameOf(error),
    errorCode: codeOf(error),
  }
}

function nameOf(error: unknown): DiagnosedErrorName {
  if (!(error instanceof Error)) {
    return "other"
  }
  return isDiagnosedErrorName(error.name) ? error.name : "other"
}

function codeOf(error: unknown): DiagnosedErrorCode {
  if (!(error instanceof Error)) {
    return "none"
  }
  const code = Reflect.get(error, "code")
  if (code === undefined) {
    return "none"
  }
  return typeof code === "string" && isDiagnosedErrorCode(code) ? code : "other"
}

/** `SwallowedFailurePlace` の形か。 */
function isSwallowedFailurePlace(value: unknown): value is SwallowedFailurePlace {
  if (typeof value !== "object" || value === null) {
    return false
  }
  const feature = Reflect.get(value, "feature")
  const place = Reflect.get(value, "place")
  return (
    typeof feature === "string" &&
    typeof place === "string" &&
    SWALLOWED_FAILURE_PLACE_KEYS.has(`${feature}:${place}`)
  )
}

/** `DiagnosedErrorName` の形か。 */
function isDiagnosedErrorName(value: unknown): value is DiagnosedErrorName {
  return typeof value === "string" && (value === "other" || Object.hasOwn(KNOWN_ERROR_NAMES, value))
}

/** `DiagnosedErrorCode` の形か。 */
function isDiagnosedErrorCode(value: unknown): value is DiagnosedErrorCode {
  return (
    typeof value === "string" &&
    (value === "none" || value === "other" || Object.hasOwn(KNOWN_ERROR_CODES, value))
  )
}
