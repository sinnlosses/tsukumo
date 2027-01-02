// 仕事のときだけ載る `report` ツール。

import { tool } from "@anthropic-ai/claude-agent-sdk"
import { z } from "zod"

import type { ExpressionChoice } from "../../../../shared/character-pack/expression-choice.ts"
import {
  REPORT_COMPONENT_SCHEMAS,
  slideComponentSchema,
} from "../../../../shared/report/a2ui-report-catalog.ts"
import { A2UI_ROOT_ID } from "../../../../shared/report/a2ui-report-outline.ts"
import type { ReportArgumentField } from "../../../../shared/report/report-argument-size.ts"
import { reportOutline, sectionLeaves } from "../../../../shared/report/report-outline.ts"
import { staticReportComponents } from "../../../../shared/report/report-static-component-list.ts"
import type { ReportTask } from "../../../../shared/report/report-task.ts"
import type {
  FigurePreference,
  ReportBodyForm,
} from "../../../../shared/session/session-default.ts"
import type { ReportCalledEvent } from "../../../../shared/session/session-event.ts"
import { isToolUseId, type ToolUseId } from "../../../../shared/session/tool-use-id.ts"
import { REPORT_TOOL_NAME } from "../../../core/tsukumo-tool-name.ts"
import { readLeafComponentFiles } from "../../../report/adapter/report-file.ts"
import {
  REPORT_A2UI_COMPONENTS_DESCRIPTION,
  REPORT_FIELD_DESCRIPTIONS,
  reportFigureDescription,
  REPORT_SECTIONS_DESCRIPTION,
  REPORT_TOOL_DESCRIPTION,
} from "../../../report/core/prompt/report-tool.ts"
import {
  REPORT_SLIDE_DESCRIPTION,
  slideVisualDescription,
  SLIDES_A2UI_COMPONENTS_DESCRIPTION,
  SLIDES_REPORT_TOOL_DESCRIPTION,
} from "../../../report/core/prompt/slide-prompt.ts"
import { hasReportField, reportRootOf } from "../../../report/core/review/report-inheritance.ts"
import type { FillableReportField } from "../../../report/core/review/report-review-type.ts"
import type { ReportDraft } from "../../../report/core/rules/draft.ts"
import { REPORT_CHANGED_FIELDS_ONLY_TEXT } from "../../../report/core/rules/procedure-rejection.ts"
import {
  a2uiStructureFaults,
  isRepairableOnly,
  repairedStructure,
  unreferencedOnlyIds,
} from "../../../report/core/rules/structure.ts"
import type { CallReview } from "../../core/call-review.ts"
import { reportEvents } from "../../core/message/sdk-report-message.ts"
import { speechShape } from "./sdk-speech-tool.ts"

/**
 * レポートを受け取るツール。差し戻しの判定の窓口はここだけ（`CallReview.judgeReport`）。
 * 通すときの戻り値は `"ok"` だけ、差し戻すときは規約違反と直し方だけを `isError` 付きで返す（画面の事情は載せない）。
 * 描くか捨てるかはこの `isError` を見て決まる。
 * レポートにする引数（締めのセリフの `closing` も）は、ここではなく `assistant` メッセージの変換が取り出す（`toSessionEvents`）。
 *
 * モデルに渡す schema の欄はどれも任意で、省いた欄は同じターンで直前に差し戻した呼び出しから引き継ぐ。
 * 判定と題には、届いた引数を `assistant` メッセージの変換と同じ `reportEvents` でイベントの形にし、
 * 描く値と同じ土台で埋めた値（`CallReview.fillReport`）を使う。
 * 組んだ値が省けない欄（{@link ALL_REQUIRED_REPORT_FIELDS}）を欠いたら、判定せずに `isError` で返す（記録の理由は `tool-error`）。
 * ただし `sessionRemaining`・`waitingLine`・`turnTitle` だけが欠けたときは差し戻さず、補って通し、記録に理由名を残す（`CallReview.noteFilledFields`）。
 * 土台を動かすのは `CallReview.pass` に流れる結果だけで、ここは読むだけ。
 *
 * 通したときだけ結果に `_meta["claude/endTurn"]` を付け、そこでターンを閉じる。
 * Claude Code はこの結果のあとに assistant を挟まず `result` を返す。この印は transcript には残らない。
 * 差し戻し（`isError`）では閉じず、モデルが直して呼び直す。
 *
 * `title` は差し戻されなかったときだけ `onReportTitle` へ渡す。
 * 差し戻された呼び出しの題を渡すと、規約違反を書いたついでの題が残ってしまう。
 * 実際に書くかどうかの判断（利用者の `/rename` を上書きしないなど）は `decideSessionTitle` が持つので、ここは渡すだけ。
 *
 * 入力は A2UI のカタログの部品の一覧 `components` だけで受ける。
 * 構造の規約に外れた一覧は、判定より先に `CallReview.judgeReportStructure` に渡し、差し戻すなら `VALIDATION_FAILED` の文を `isError` で返す。
 * 画像を持たない辿れない部品・節の先頭の `memo` の `Note`・`favor` の無い `favorOptions` だけなら、渡さずに、部品を捨てるか補正して通す（`CallReview.noteRepairedStructure`）。
 * 構造の検査は、届いた一覧の根を土台で埋めた根に替えて当てる（根で相方の欄を見る検査が、引き継いだ相方を見落とさないため）。
 * 埋めた値の一覧そのものには当てない。根を書かない一覧では、それが土台の本文を引き継いだ一覧になるため。
 */
export function reportTool(
  expressions: readonly ExpressionChoice[],
  review: CallReview,
  onReportTitle: (title: string) => void,
  cwd: string,
  figurePreference: FigurePreference,
  reportBodyForm: ReportBodyForm,
) {
  const expressionNames = expressions.map((choice) => choice.name)
  const answer = async (report?: ReportCalledEvent) => {
    const missing = missingReportFields(report)
    const unfillable = missing.filter((field) => !isFillableField(field))
    if (report === undefined || unfillable.length > 0) {
      return {
        content: [{ type: "text" as const, text: missingFieldsText(unfillable) }],
        isError: true,
      }
    }
    review.noteFilledFields(missing.filter(isFillableField))
    const { components } = staticReportComponents(report.components)
    const fileContents = await readLeafComponentFiles(cwd, sectionLeaves(reportOutline(components)))
    const verdict = review.judgeReport(
      reportDraftOf(report, { components, fileContents, figurePreference, reportBodyForm }),
    )
    if (verdict.kind === "rejected") {
      return { content: [{ type: "text" as const, text: verdict.text }], isError: true }
    }
    if (report.title !== undefined) {
      onReportTitle(report.title)
    }
    return {
      content: [{ type: "text" as const, text: "ok" }],
      _meta: { [END_TURN_META_KEY]: true },
    }
  }

  return tool(
    REPORT_TOOL_NAME,
    REPORT_TOOL_DESCRIPTIONS[reportBodyForm],
    a2uiInputShape(expressions, figurePreference, reportBodyForm),
    async (input) => {
      const called = reportEvents(handlerToolUseId(), input, expressionNames).find(
        (event) => event.kind === "report",
      )
      const report = called === undefined ? undefined : review.fillReport(called)
      const filledRoot = report === undefined ? undefined : reportRootOf(report)
      const components = input.components.map((part) =>
        filledRoot !== undefined && part.id === A2UI_ROOT_ID && part.component === "Report"
          ? { ...filledRoot, ...part }
          : part,
      )
      const faults = a2uiStructureFaults(components, reportBodyForm)
      const structure =
        faults.length === 0 || isRepairableOnly(faults)
          ? { kind: "accepted" as const }
          : review.judgeReportStructure(faults)
      if (structure.kind === "rejected") {
        return { content: [{ type: "text" as const, text: structure.text }], isError: true }
      }
      const repaired =
        report === undefined ? undefined : repairedStructure(report.components, faults)
      if (repaired !== undefined && repaired.reasons.length > 0) {
        review.noteRepairedStructure(
          repaired.reasons,
          (parts) => repairedStructure(parts, faults).components,
        )
      }
      const mended =
        report === undefined || repaired === undefined
          ? report
          : { ...report, components: repaired.components }
      const dropped = unreferencedOnlyIds(components, faults)
      if (dropped.length > 0) {
        review.noteDroppedParts(dropped)
        return answer(
          mended === undefined
            ? undefined
            : {
                ...mended,
                components: mended.components.filter((part) => !dropped.includes(part.id)),
              },
        )
      }
      return answer(mended)
    },
  )
}

/** 組んだ値に無い省けない欄。組めなかった（`report` が無い）ときは省けない欄の全部。 */
export function missingReportFields(report?: ReportCalledEvent): readonly ReportArgumentField[] {
  return report === undefined
    ? ALL_REQUIRED_REPORT_FIELDS
    : requiredFieldsOf(report).filter((field) => !hasReportField(report, field))
}

/** 組んだ値を記法の条の入力にする。 */
export function reportDraftOf(
  report: ReportCalledEvent,
  judged: Pick<ReportDraft, "components" | "fileContents" | "figurePreference" | "reportBodyForm">,
): ReportDraft {
  return {
    conclusion: report.conclusion,
    conclusionSentenceChars: report.conclusionSentenceChars,
    keyFigures: report.keyFigures,
    components: judged.components,
    favor: report.favor,
    checks: report.checks,
    fileContents: judged.fileContents,
    task: report.task,
    workPlanClosing: report.workPlanClosing,
    figurePreference: judged.figurePreference,
    reportBodyForm: judged.reportBodyForm,
    speechTexts: [report.closing, report.waitingLine].flatMap((speech) =>
      speech.kind === "speech" ? [speech.text] : [],
    ),
  }
}

/**
 * モデルに渡す引数の形。`Report` の欄に説明を付け、締めのセリフと待ちの一言だけ、表情を選べる名前に絞る。
 * 結論の説明は `Report` の部品の定義が持つ。セリフの長さは欄の説明が言うので、`text` には説明を付けない。
 */
export function a2uiInputShape(
  expressions: readonly ExpressionChoice[],
  figurePreference: FigurePreference,
  reportBodyForm: ReportBodyForm,
) {
  const { Report, Section, ...others } = REPORT_COMPONENT_SCHEMAS
  const { shape } = Report
  const described = REPORT_FIELD_DESCRIPTIONS
  // closing と waitingLine が同じ定義を参照し、表情の列挙と説明を schema に1回だけ載せる。
  const speech = z
    .object({ ...speechShape(expressions), text: z.string() })
    .meta({ id: "Speech" })
    .optional()
  const fields = {
    task: shape.task.describe(described.task),
    retrospective: shape.retrospective.describe(described.retrospective),
    favor: shape.favor.describe(described.favor),
    checks: shape.checks.describe(described.checks),
    sources: shape.sources.describe(described.sources),
    terms: shape.terms.describe(described.terms),
    title: shape.title.describe(described.title),
    turnTitle: shape.turnTitle.describe(described.turnTitle),
    sessionSummary: shape.sessionSummary.describe(described.sessionSummary),
    sessionRemaining: shape.sessionRemaining.describe(described.sessionRemaining),
    continueRequest: shape.continueRequest.describe(described.continueRequest),
    nextSteps: shape.nextSteps.describe(described.nextSteps),
    closing: speech.describe(described.closing),
    waitingLine: speech.describe(described.waitingLine),
  }
  const body =
    reportBodyForm === "sections"
      ? {
          root: Report.extend({
            figure: shape.figure.describe(reportFigureDescription(figurePreference)),
            ...fields,
          }),
          part: Section.describe(REPORT_SECTIONS_DESCRIPTION),
          description: REPORT_A2UI_COMPONENTS_DESCRIPTION,
        }
      : {
          root: Report.omit({ figure: true, figureNone: true }).extend(fields),
          part: slideComponentSchema
            .extend({
              visual: slideComponentSchema.shape.visual.describe(
                slideVisualDescription(figurePreference),
              ),
            })
            .describe(REPORT_SLIDE_DESCRIPTION),
          description: SLIDES_A2UI_COMPONENTS_DESCRIPTION,
        }
  return {
    components: z
      .array(z.discriminatedUnion("component", [body.root, body.part, ...Object.values(others)]))
      .min(1)
      .describe(body.description),
  }
}

const REPORT_TOOL_DESCRIPTIONS = {
  sections: REPORT_TOOL_DESCRIPTION,
  slides: SLIDES_REPORT_TOOL_DESCRIPTION,
} as const satisfies Record<ReportBodyForm, string>

/**
 * 組んだ値で省けない欄。モデルに渡す schema ではどれも任意で、省いた欄は差し戻した呼び出しから引き継ぐ。
 * `sessionRemaining` は作業を終えた（`task.outcome` が `finished`）ときは省いても記録に残さない。
 * `figure` は省ける（省くと図なしとして描かれる）。
 * `sessionRemaining`・`waitingLine`・`turnTitle` は欠けても差し戻さず補って通す（{@link isFillableField}）。
 */
const ALL_REQUIRED_REPORT_FIELDS = [
  "conclusion",
  "sessionRemaining",
  "closing",
  "waitingLine",
  "turnTitle",
] as const satisfies readonly ReportArgumentField[]

/** 欠けても差し戻さず補う欄。`sessionRemaining` は `unrecorded`、`waitingLine` は控えの行、`turnTitle` は「無い」になり、通した呼び出しの記録に残す。 */
function isFillableField(field: ReportArgumentField): field is FillableReportField {
  return field === "sessionRemaining" || field === "waitingLine" || field === "turnTitle"
}

function requiredFieldsOf(report: { readonly task: ReportTask }): readonly ReportArgumentField[] {
  const finished = report.task.kind === "task" && report.task.outcome === "finished"
  return finished
    ? ALL_REQUIRED_REPORT_FIELDS.filter((field) => field !== "sessionRemaining")
    : ALL_REQUIRED_REPORT_FIELDS
}

/** handler で組む `report` のイベントの id。土台で埋めるだけで、預かりの突き合わせには使わない。 */
function handlerToolUseId(): ToolUseId {
  const id = "report-handler"
  if (!isToolUseId(id)) {
    throw new Error(`handler の呼び出しの ID が綴りの規則に通らない: ${id}`)
  }
  return id
}

/** 省けない欄が組んだ値に無いときの戻り値。欄の名前だけを載せ、モデルが書いた本文は写さない。 */
function missingFieldsText(missing: readonly ReportArgumentField[]): string {
  return (
    `Input validation error: ${REPORT_TOOL_NAME} に省けない欄が無い（渡さず、引き継ぐ差し戻しも無い）: ${missing.join(", ")}\n` +
    REPORT_CHANGED_FIELDS_ONLY_TEXT
  )
}

/** ツールの結果の `_meta` に true で載せると、Claude Code がそこでターンを閉じるキー。 */
const END_TURN_META_KEY = "claude/endTurn"
