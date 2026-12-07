// `report` の差し戻しのあとの出し直しで、渡さなかった欄を直前に差し戻した呼び出しの値で埋める段。
// 動いているとき（`CallReview.pass` の頭）と、transcript からの組み直し（復元・セッションの中身）の両方が同じ段を通す。
// handler が判定と題に使う値も、同じ土台から `fill` で組む（土台は1つで、イベントの流れだけが動かす）。
//
// 土台は会話の中身なので、このメモリの中にだけ置き、ログにもファイルにも書かない。

import { keys, pick } from "remeda"

import { A2UI_ROOT_ID } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  REPORT_ARGUMENT_FIELDS,
  type ReportArgumentField,
} from "../../../../shared/report/report-argument-size.ts"
import type { ReportCalledEvent, SessionEvent } from "../../../../shared/session/session-event.ts"

export type ReportInheritance = {
  /**
   * 届いたイベントを1つずつ通す（メインのイベントだけを渡す）。変えるのは `report` だけで、ほかはそのまま返す。
   * `report` は {@link ReportInheritance.fill} で埋めたうえで、結果が届くまで預かる。
   *
   * 土台は、同じ `toolUseId` の `tool-finished` が `isError` で届いた（差し戻した）`report` の、埋めたあとの姿。
   * handler に届かずに落ちた呼び出しも、届いて差し戻した呼び出しも同じに扱う。
   * 差し戻しが続けば、いちばん新しい差し戻しに置き換わる。
   * 受け付けた（`isError` でない `tool-finished`）とき、ターンの頭（`session-info`・`turn-started`・`turn-resumed`）、
   * ターンの終わり（`turn-finished`）、利用者の新しい言葉（`request`・`aside`）で捨てる。
   */
  readonly pass: (event: SessionEvent) => SessionEvent
  /**
   * `report` を土台で埋めて返す（預からず、土台も変えない）。土台が無ければそのまま返す。
   * 渡さなかった欄（`argumentChars.fields` に無い欄）のうち土台が持っていた欄（土台が渡したか引き継いだ欄）を土台の値で埋め、
   * その名前を `inheritedFields` に入れる。
   * 空の値（`favor: ""`・`checks: []`）を渡した欄は渡した欄なので、引き継がずに上書きになる。
   */
  readonly fill: (report: ReportCalledEvent) => ReportCalledEvent
}

/** {@link ReportInheritance} を1つ作る。動いているセッション1つ、または組み直す transcript 1本に1つ。 */
export function createReportInheritance(): ReportInheritance {
  let base: ReportCalledEvent | undefined
  // 結果（`tool-finished`）をまだ受け取っていない `report`（埋めたあとの姿）。
  let held: readonly ReportCalledEvent[] = []

  const fill = (report: ReportCalledEvent): ReportCalledEvent =>
    base === undefined ? report : inherited(report, base)

  return {
    pass: (event) => {
      switch (event.kind) {
        case "report": {
          const filled = fill(event)
          held = [...held, filled]
          return filled
        }
        case "tool-finished": {
          const report = held.find((candidate) => candidate.toolUseId === event.toolUseId)
          if (report !== undefined) {
            held = held.filter((candidate) => candidate !== report)
            base = event.isError ? report : undefined
          }
          return event
        }
        case "turn-finished":
          held = []
          base = undefined
          return event
        default:
          if (REPORT_INHERITANCE_BOUNDARIES.has(event.kind)) {
            base = undefined
          }
          return event
      }
    },
    fill,
  }
}

/** その欄を、渡したか引き継いだか。 */
export function hasReportField(report: ReportCalledEvent, field: ReportArgumentField): boolean {
  return report.argumentChars.fields[field] !== undefined || report.inheritedFields.includes(field)
}

/** 土台を捨てる境目。ターンの頭と終わり、利用者の新しい言葉。 */
const REPORT_INHERITANCE_BOUNDARIES: ReadonlySet<SessionEvent["kind"]> = new Set([
  "session-info",
  "turn-started",
  "turn-resumed",
  "turn-finished",
  "request",
  "aside",
] as const satisfies readonly SessionEvent["kind"][])

/**
 * 本文を渡す欄。図も本文と一緒に `components` に載るので、どれか1つを渡したら、ほかは引き継がない。
 * 本文を渡した出し直しの根の欄は、{@link ROOT_INHERITANCE} の扱いで根の鍵ごとに埋める。
 */
const BODY_FIELDS = ["sections", "body", "figure"] as const satisfies readonly ReportArgumentField[]

type ReportRoot = Extract<ReportCalledEvent["components"][number], { readonly component: "Report" }>

/** 本文を出し直しから取るときの、根の鍵の引き継ぎ方。 */
type RootInheritance =
  /** 出し直しの根に無く、土台の根に在れば写す。 */
  | "copy"
  /** イベントの欄として引き継ぎ、根へは写さない。 */
  | "event-field"
  /** `figure` と `figureNone` の2つを、出し直しの根がどちらも持たないときだけ写す。`figure` は指す ID の部品が今回の一覧に在るときだけ。 */
  | "figure-frame"
  /** 出し直しの根に無ければ写し、`blocks` は今回の一覧に在る ID だけに絞る。 */
  | "retrospective"
  /** 出し直しの値だけを使う。 */
  | "resent-only"

const ROOT_INHERITANCE = {
  id: "resent-only",
  component: "resent-only",
  children: "resent-only",
  task: "event-field",
  workPlanClosing: "event-field",
  conclusion: "event-field",
  keyFigures: "event-field",
  keyFigureConditions: "copy",
  workDone: "copy",
  notDone: "copy",
  figure: "figure-frame",
  figureNone: "figure-frame",
  retrospective: "retrospective",
  favor: "event-field",
  favorOptions: "copy",
  checks: "event-field",
  sources: "copy",
  terms: "copy",
  title: "event-field",
  sessionSummary: "event-field",
  sessionRemaining: "event-field",
  continueRequest: "event-field",
  nextSteps: "copy",
  closing: "event-field",
  waitingLine: "event-field",
  defs: "copy",
} as const satisfies Record<keyof ReportRoot, RootInheritance>

/** 根の `Report` の props。部品の一覧が根を持たなければ undefined。 */
export function reportRootOf(report: ReportCalledEvent) {
  return report.components.find(
    (part): part is Extract<typeof part, { component: "Report" }> =>
      part.id === A2UI_ROOT_ID && part.component === "Report",
  )
}

function inherited(event: ReportCalledEvent, base: ReportCalledEvent): ReportCalledEvent {
  const passedBody = BODY_FIELDS.some((field) => event.argumentChars.fields[field] !== undefined)
  const fields = new Set(
    REPORT_ARGUMENT_FIELDS.filter(
      (field) =>
        event.argumentChars.fields[field] === undefined &&
        hasReportField(base, field) &&
        !(passedBody && BODY_FIELDS.some((bodyField) => bodyField === field)),
    ),
  )
  const fromBody = BODY_FIELDS.some((field) => fields.has(field)) ? base : event
  const from = (field: ReportArgumentField): ReportCalledEvent => (fields.has(field) ? base : event)
  const eventRoot = reportRootOf(event)
  const baseRoot = reportRootOf(base)
  const rootProps =
    fromBody === event && eventRoot !== undefined && baseRoot !== undefined
      ? inheritedRootProps(eventRoot, baseRoot, new Set(event.components.map((part) => part.id)))
      : {}
  const keepsFigure = rootProps.figure !== undefined || rootProps.figureNone !== undefined
  const components =
    fromBody === base
      ? base.components
      : event.components.map((part) => (part === eventRoot ? { ...part, ...rootProps } : part))
  return {
    ...event,
    inheritedFields: keepsFigure ? [...fields, "figure"] : [...fields],
    task: from("task").task,
    workPlanClosing: from("workPlanClosing").workPlanClosing,
    conclusion: from("conclusion").conclusion,
    conclusionSentenceChars: from("conclusion").conclusionSentenceChars,
    conclusionFirstSentence: from("conclusion").conclusionFirstSentence,
    keyFigures: from("keyFigures").keyFigures,
    droppedCount: fromBody.droppedCount,
    brokenFenceCount: fromBody.brokenFenceCount,
    components,
    favor: from("favor").favor,
    checks: from("checks").checks,
    title: from("title").title,
    sessionSummary: from("sessionSummary").sessionSummary,
    sessionRemaining: from("sessionRemaining").sessionRemaining,
    closing: from("closing").closing,
    waitingLine: from("waitingLine").waitingLine,
  }
}

/** 出し直しの根に重ねる、土台の根の値。渡したかは出し直しの根の鍵で見るので、空の値を渡した欄は上書きになる。 */
function inheritedRootProps(
  eventRoot: ReportRoot,
  baseRoot: ReportRoot,
  ids: ReadonlySet<string>,
): Partial<ReportRoot> {
  const omitted = (key: keyof ReportRoot) => eventRoot[key] === undefined
  const copied = pick(
    baseRoot,
    rootKeysOf("copy").filter((key) => omitted(key) && baseRoot[key] !== undefined),
  )
  const figureFrame = rootKeysOf("figure-frame").every(omitted)
    ? {
        ...(baseRoot.figure !== undefined && ids.has(baseRoot.figure)
          ? { figure: baseRoot.figure }
          : {}),
        ...(baseRoot.figureNone === undefined ? {} : { figureNone: baseRoot.figureNone }),
      }
    : {}
  const retrospective = omitted("retrospective") ? baseRoot.retrospective : undefined
  return {
    ...copied,
    ...figureFrame,
    ...(retrospective === undefined
      ? {}
      : {
          retrospective: {
            ...retrospective,
            ...(retrospective.blocks === undefined
              ? {}
              : { blocks: retrospective.blocks.filter((id) => ids.has(id)) }),
          },
        }),
  }
}

function rootKeysOf(rule: RootInheritance): readonly (keyof ReportRoot)[] {
  return keys(ROOT_INHERITANCE).filter((key) => ROOT_INHERITANCE[key] === rule)
}
