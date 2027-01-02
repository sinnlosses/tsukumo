/* oxlint-disable tsukumo/report-event-literal -- report イベントを組み立てる本体 */
// テストが使う、手で書いた架空の `report` イベント（`SessionEvent`）と `ReportDraft` の組み立て。
// 既定は欄の「無い」の値で、呼ぶ側は確かめたい欄だけを渡す。
// `conclusionSentenceChars` は、渡さなければ `conclusion` を1要素として数える。

import { z } from "zod"

import { parseConclusion } from "../../src/server/report/core/body/conclusion-sentence.ts"
import type { ReportDraft } from "../../src/server/report/core/rules/draft.ts"
import {
  a2uiReportComponentSchema,
  LEAF_COMPONENT_KINDS,
  type RecordedReportFigure,
} from "../../src/shared/report/a2ui-report-catalog.ts"
import { A2UI_ROOT_ID } from "../../src/shared/report/a2ui-report-outline.ts"
import type { LeafComponent } from "../../src/shared/report/report-block.ts"
import type { ReportCalledEvent } from "../../src/shared/session/session-event.ts"
import { checkedToolUseId } from "./tool-use-id.ts"

/** 組み立てに渡す振り返り。 */
type ReportRetrospective =
  | { readonly kind: "none" }
  | {
      readonly kind: "recorded"
      readonly summary: string
      readonly drafts: readonly string[]
      readonly blocks: readonly LeafComponent[]
    }

const COMPONENT_OF_KIND: ReadonlyMap<string, string> = new Map(
  Object.entries(LEAF_COMPONENT_KINDS).map(([component, kind]) => [kind, component]),
)

/** 節。`blocks` は内容部品の値。 */
export type SectionInput = {
  readonly heading: string
  readonly blocks: readonly unknown[]
}

/** `reportEvent` に渡す欄。`toolUseId` だけは素の文字列で受ける。 */
export type ReportEventInput = Partial<Omit<ReportCalledEvent, "kind" | "toolUseId">> & {
  readonly toolUseId?: string
}

/** 結論の文字列を1要素の並びとして畳む。空白だけなら要素なし。 */
function parseSingleSentence(conclusion: string) {
  return parseConclusion(conclusion.trim() === "" ? [] : [conclusion])
}

/** `report` ツールの呼び出し1件。 */
export function reportEvent(input: ReportEventInput = {}): ReportCalledEvent {
  const { toolUseId, ...overrides } = input
  const conclusion = overrides.conclusion ?? "架空の結論"
  return {
    kind: "report",
    toolUseId: checkedToolUseId(toolUseId ?? "fictional-report"),
    argumentChars: { total: 0, fields: {} },
    inheritedFields: [],
    conclusion,
    conclusionSentenceChars: parseSingleSentence(conclusion)?.conclusionSentenceChars ?? [],
    conclusionFirstSentence: parseSingleSentence(conclusion)?.conclusionFirstSentence ?? "",
    keyFigures: [],
    favor: "",
    checks: [],
    task: { kind: "none" },
    workPlanClosing: "none",
    closing: { kind: "none" },
    waitingLine: { kind: "none" },
    droppedCount: 0,
    title: undefined,
    sessionSummary: undefined,
    sessionRemaining: { kind: "unrecorded" },
    turnTitle: undefined,
    components: [],
    imageSizes: [],
    unshelvedImages: [],
    ...overrides,
  }
}

/** 節だけを渡す `report` ツールの呼び出し1件。`components` は節から直接組む。 */
export function reportOfSections(
  sections: readonly SectionInput[],
  droppedCount = 0,
): ReportCalledEvent {
  return reportEvent({
    droppedCount,
    components: componentsOfSections(
      sections,
      { kind: "none", reason: "unrecorded" },
      { kind: "none" },
    ),
  })
}

/**
 * 節・図・振り返り（塊つき）を渡す `report` ツールの呼び出し1件。`components` はそれらから直接組む。
 */
export function reportOfDrawn(
  overrides: Omit<ReportEventInput, "components"> & {
    readonly sections?: readonly SectionInput[]
    readonly figure?: RecordedReportFigure
    readonly retrospective?: ReportRetrospective
  },
): ReportCalledEvent {
  const { sections, figure, retrospective, ...rest } = overrides
  return reportEvent({
    ...rest,
    components: componentsOfSections(
      sections ?? [],
      figure ?? { kind: "none", reason: "unrecorded" },
      retrospective ?? { kind: "none" },
    ),
  })
}

/** `reportDraft` に渡す欄。`components` の代わりに節・図・振り返りで渡すと、直接組んで `components` になる。 */
export type ReportDraftInput = Partial<ReportDraft> & {
  readonly sections?: readonly SectionInput[]
  readonly figure?: RecordedReportFigure
  readonly retrospective?: ReportRetrospective
}

/** 記法の検査にかけるレポート1件。 */
export function reportDraft(input: ReportDraftInput = {}): ReportDraft {
  const { sections, figure, retrospective, ...overrides } = input
  const conclusion = overrides.conclusion ?? "架空の結論"
  const components =
    overrides.components ??
    componentsOfSections(
      sections ?? [],
      figure ?? { kind: "none", reason: "unrecorded" },
      retrospective ?? { kind: "none" },
    )
  return {
    conclusion,
    conclusionSentenceChars: parseSingleSentence(conclusion)?.conclusionSentenceChars ?? [],
    keyFigures: [],
    favor: "",
    checks: [],
    fileContents: new Map(),
    task: { kind: "none" },
    workPlanClosing: "none",
    figurePreference: "text",
    reportBodyForm: "sections",
    ...overrides,
    components,
  }
}

/**
 * 節・図・振り返りを部品の一覧に並べる。部品の ID は並びの位置から振る。
 * 節が無いまま図か振り返りの部品だけがあるときは、根の子が空にならないよう空の段落の節を1つ置く。
 */
export function componentsOfSections(
  sections: readonly SectionInput[],
  figure: RecordedReportFigure,
  retrospective: ReportRetrospective,
): ReportDraft["components"] {
  const hasDrawn =
    figure.kind !== "none" || (retrospective.kind === "recorded" && retrospective.blocks.length > 0)
  const placeholder: SectionInput = {
    heading: "",
    blocks: [{ kind: "text", text: "", fold: "", aside: "" }],
  }
  const placed = (sections.length === 0 && hasDrawn ? [placeholder] : sections).flatMap(
    (section, index) => {
      const id = `section-${String(index + 1)}`
      const parts = section.blocks.map((block, position) =>
        leafPart(`${id}-${String(position + 1)}`, block),
      )
      const children = parts.map((part) => part.id)
      return parts.length === 0
        ? []
        : [{ node: { id, component: "Section", heading: section.heading, children }, parts }]
    },
  )
  if (placed.length === 0) {
    return []
  }

  const figureParts = figure.kind === "none" ? [] : [leafPart("figure", figure)]
  const retrospectiveParts =
    retrospective.kind === "recorded"
      ? retrospective.blocks.map((block, index) =>
          leafPart(`retrospective-${String(index + 1)}`, block),
        )
      : []
  const root = {
    id: A2UI_ROOT_ID,
    component: "Report",
    ...(figure.kind !== "none"
      ? { figure: "figure" }
      : figure.reason !== "unrecorded"
        ? { figureNone: figure.reason }
        : {}),
    ...(retrospective.kind === "recorded"
      ? {
          retrospective: {
            summary: retrospective.summary,
            drafts: retrospective.drafts,
            ...(retrospectiveParts.length > 0
              ? { blocks: retrospectiveParts.map((part) => part.id) }
              : {}),
          },
        }
      : {}),
    children: placed.map((section) => section.node.id),
  }

  return z
    .array(a2uiReportComponentSchema)
    .parse([
      root,
      ...placed.flatMap((section) => [section.node, ...section.parts]),
      ...figureParts,
      ...retrospectiveParts,
    ])
}

/** 内容部品の値1つを、同名の内容部品にする。部品の無い `kind` は、一覧の parse で例外になる。 */
function leafPart(id: string, block: unknown) {
  const { kind, ...props } = z.looseObject({ kind: z.string() }).parse(block)
  return { id, component: COMPONENT_OF_KIND.get(kind), ...props }
}
