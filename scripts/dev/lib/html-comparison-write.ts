// HTML 版とレポート版を同じ題材・同じ書き手に書かせる見比べの、依頼の文・判定・疑似セッションの組み立て。
// 外のプロセスを起こさない純粋な部分だけを持つ。題材はすべて架空のものだけを受ける。

import { unique } from "remeda"
import { z } from "zod"

import { REPORT_NOTATION_PROMPT } from "../../../src/server/report/core/prompt/report-notation.ts"
import { REPORT_TOOL_DESCRIPTION } from "../../../src/server/report/core/prompt/report-tool.ts"
import { REPORT_REJECTION_MODES } from "../../../src/server/report/core/rules/rejection-mode.ts"
import {
  reportRejectionText,
  reportViolations,
} from "../../../src/server/report/core/rules/report-violation.ts"
import {
  a2uiInputShape,
  missingReportFields,
  reportDraftOf,
} from "../../../src/server/session-driver/adapter/sdk/sdk-report-tool.ts"
import { reportEvents } from "../../../src/server/session-driver/core/message/sdk-report-message.ts"
import {
  type ExpressionChoice,
  expressionRoleName,
} from "../../../src/shared/character-pack/expression-choice.ts"
import { EXPRESSIONS } from "../../../src/shared/character-pack/expression.ts"
import { staticReportComponents } from "../../../src/shared/report/report-static-component-list.ts"
import { type ReportTaskOutcome, reportTaskSchema } from "../../../src/shared/report/report-task.ts"
import { isToolUseId, type ToolUseId } from "../../../src/shared/session/tool-use-id.ts"
import { extractComponents, judgeOutput } from "./a2ui-output-judge.ts"
import { A2UI_STRUCTURE_RULES } from "./a2ui-structure-rule.ts"

/** 題材。`task` はタスクの作業の題材だけが持ち、無ければタスクの作業ではない。 */
export type ComparisonTopic = {
  readonly id: string
  readonly request: string
  readonly facts: string
  readonly task?: { readonly id: string; readonly outcome: ReportTaskOutcome }
}

/**
 * レポート版の判定。`schema` は Claude Code が引数の検査で返す差し戻し、`required` は省けない欄の差し戻しで、どちらも何度でも起きる。
 * `structure`・`violation` は tsukumo の差し戻しで、本番と同じく1回ずつしか差し戻さない（2回目は通して描く）。
 * 差し戻したときの `spent` は、次の判定に渡す使い切った段。
 */
export type ReportJudgement =
  | { readonly kind: "accepted"; readonly components: readonly unknown[] }
  | {
      readonly kind: "rejected"
      readonly stage: RejectionStage
      readonly codes: readonly string[]
      readonly retryText: string
      readonly components?: readonly unknown[]
      readonly spent: ReadonlySet<OnceRejectionStage>
    }

export type OnceRejectionStage = "structure" | "violation"

export type RejectionStage = "schema" | "required" | OnceRejectionStage

const topicSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/u),
  request: z.string().min(1),
  facts: z.string().min(1),
  task: reportTaskSchema.pick({ id: true, outcome: true }).optional(),
})

/** 題材のファイルの中身を読む。id が重なる・崩れた形なら投げる（起動時の前提不足）。 */
export function parseTopics(raw: unknown): readonly ComparisonTopic[] {
  const topics = z.array(topicSchema).min(1).parse(raw)
  const ids = topics.map((topic) => topic.id)
  if (new Set(ids).size !== ids.length) {
    throw new Error(`題材の id が重なっている: ${ids.join(", ")}`)
  }
  return topics
}

/** 両版に同じに渡す依頼の文。report の欄の名前は書かない（HTML 版にも同じ文が渡る）。 */
export function writerRequest(topic: ComparisonTopic): string {
  const work =
    topic.task === undefined
      ? "この依頼はタスクの作業ではない（タスクの ID は無い）。"
      : `この依頼はタスク ${topic.task.id} の作業で、終わり方は ${topic.task.outcome}。`
  return `${topic.request}\n${work}\n\n${topic.facts}`
}

/** HTML 版の書き手に渡す system prompt。暗い面・外のネットワークなし・スクリプトなしでも読めることを固定する。 */
export function htmlSystemPrompt(): string {
  return [
    "あなたは作業の報告を、読み手に最も速く伝わる 1 枚の HTML として書く。見た目・配置・図・色は自由に決めてよい。",
    "条件: 1 つのファイルで完結させる（CSS と SVG は中に書く）。外のネットワーク（CDN・Web フォント・画像の URL）を読まない。",
    "暗い背景の画面の中で読まれるので、暗い地に明るい字で書く。スクリプトが止まっていても全部の内容が読めるようにする。",
    "本文は日本語で書く。材料に無い事実を足さない。",
    "出力は <!doctype html> から </html> までの HTML 1 つだけにする（説明文・コードフェンスは付けない）。",
  ].join("\n")
}

/** レポート版の書き手に渡す system prompt。本番の `report` のツールの説明・引数の JSON Schema・記法の節をそのまま渡す。 */
export function reportSystemPrompt(): string {
  const inputSchema = z.toJSONSchema(
    z.object(a2uiInputShape(ALL_EXPRESSION_CHOICES, "chart", "sections")),
    {
      io: "input",
    },
  )
  return [
    "あなたは作業の報告を tsukumo の report ツールの components 引数として書く。出力は JSON の配列 1 つだけにする（説明文・コードフェンスは付けない）。",
    `report ツールの説明: ${REPORT_TOOL_DESCRIPTION}`,
    A2UI_STRUCTURE_RULES,
    "report ツールの引数の JSON Schema（本番と同じ形）。使える部品はこの中に定義されたものだけ。",
    JSON.stringify(inputSchema),
    REPORT_NOTATION_PROMPT,
  ].join("\n\n")
}

/** 書き手の出力から HTML を取り出す。コードフェンスや前後の説明は読み飛ばす。無ければ undefined。 */
export function extractHtml(text: string): string | undefined {
  const start = text.search(/<!doctype html|<html/iu)
  const closing = text.toLowerCase().lastIndexOf("</html>")
  return start < 0 || closing < start ? undefined : text.slice(start, closing + "</html>".length)
}

/**
 * 本番の `report` と同じ順で判定する: 引数の検査（部品ごとの形）→ 構造の検査 → 省けない欄 → 記法の条。
 * `spent` は、このターンですでに差し戻した1回きりの段。使い切った段は通す。
 * 手続きの差し戻し（ワークプラン・バックグラウンドのシェルなど）は、ターンの外の状態を読むので見ない。
 */
export function judgeReport(text: string, spent: ReadonlySet<OnceRejectionStage>): ReportJudgement {
  const components = extractComponents(text)
  const shape = judgeOutput(text)
  const schemaFaults = shape.faults.filter((fault) => fault.source === "schema")
  if (components === undefined || schemaFaults.length > 0) {
    return {
      kind: "rejected",
      stage: "schema",
      codes: schemaFaults.map((fault) => fault.code),
      retryText: shape.retryText,
      components,
      spent,
    }
  }
  const structureFaults = shape.faults.filter((fault) => fault.source === "structure")
  if (structureFaults.length > 0 && !spent.has("structure")) {
    return {
      kind: "rejected",
      stage: "structure",
      codes: structureFaults.map((fault) => fault.code),
      retryText: shape.retryText,
      components,
      spent: new Set([...spent, "structure"]),
    }
  }
  const report = reportEvents(comparisonToolUseId(), { components }, EXPRESSIONS).find(
    (event) => event.kind === "report",
  )
  const missing = missingReportFields(report)
  if (report === undefined || missing.length > 0) {
    return {
      kind: "rejected",
      stage: "required",
      codes: missing.map((field) => `missing-${field}`),
      retryText: `Input validation error: 省けない欄が無い: ${missing.join(", ")}`,
      components,
      spent,
    }
  }
  if (spent.has("violation")) {
    return { kind: "accepted", components }
  }
  const rejecting = reportViolations(
    reportDraftOf(report, {
      components: staticReportComponents(report.components).components,
      fileContents: new Map(),
      figurePreference: "chart",
      reportBodyForm: "sections",
    }),
  ).filter((violation) => REPORT_REJECTION_MODES[violation.kind] === "reject")
  return rejecting.length === 0
    ? { kind: "accepted", components }
    : {
        kind: "rejected",
        stage: "violation",
        codes: unique(rejecting.map((violation) => violation.kind)),
        retryText: reportRejectionText(rejecting),
        components,
        spent: new Set([...spent, "violation"]),
      }
}

/** 撮影の道具に渡す疑似セッションの索引。同梱の索引の場面の並びだけを、見比べの場面に差し替える。 */
export function sessionIndexFor(baseIndex: unknown, sceneNames: readonly string[]): unknown {
  const base = z.looseObject({ turns: z.array(z.string()) }).parse(baseIndex)
  return { ...base, turns: [...sceneNames] }
}

/** 1つの題材のレポート版を描く場面。依頼 → `report` → 結果 → ターンの終わり。 */
export function reportScene(topic: ComparisonTopic, components: readonly unknown[]): unknown {
  const toolUseId = `fake-html-comparison-${topic.id}`
  return {
    name: topic.id,
    steps: [
      {
        afterMs: 0,
        event: { kind: "request", text: topic.request, images: [], documents: [] },
      },
      { afterMs: 1500, event: { kind: "report", toolUseId, components } },
      {
        afterMs: 1550,
        event: { kind: "tool-finished", toolUseId, content: "ok", isError: false },
      },
      { afterMs: 2300, event: { kind: "turn-finished", outcome: { kind: "completed" } } },
    ],
  }
}

const ALL_EXPRESSION_CHOICES = EXPRESSIONS.map((name) => ({
  name,
  role: expressionRoleName(name),
})) satisfies readonly ExpressionChoice[]

function comparisonToolUseId(): ToolUseId {
  const id = "html-comparison"
  if (!isToolUseId(id)) {
    throw new Error(`見比べの呼び出しの ID が綴りの規則に通らない: ${id}`)
  }
  return id
}
