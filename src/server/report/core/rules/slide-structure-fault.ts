// 構造の規約のうち、本文の組み方で変わる条。書ける部品の名前・根の子と supports に置く部品・`Slide` の欄の置き場と、その理由の文。

import { REPORT_COMPONENT_SCHEMAS } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { ReportBodyForm } from "../../../../shared/session/session-default.ts"

export type SlideStructureFaultKind =
  | "report-child-not-slide"
  | "supports-not-slide"
  | "slide-without-body"
  | "slide-text-not-paragraph"
  | "slide-visual-prose"

/** `Slide` の参照の欄。 */
export type SlideSlot = "slide-visual" | "slide-text" | "slide-details"

type BodyPartFaultKind =
  | "report-child-not-section"
  | "supports-not-section"
  | "report-child-not-slide"
  | "supports-not-slide"

/** その組み方の書き手が書ける部品の名前か。`slides` は `Section` を知らず `Slide` を知る。 */
export function isWritableComponent(component: string, reportBodyForm: ReportBodyForm): boolean {
  return WRITABLE_COMPONENT_NAMES[reportBodyForm].has(component)
}

/** 根の子と `checks` の `supports` に、その組み方の本文の部品でないものを置いたときの違反。 */
export function bodyPartFault(
  slot: "report-child" | "supports",
  component: string,
  reportBodyForm: ReportBodyForm,
): BodyPartFaultKind | undefined {
  const rule = BODY_PART_RULES[reportBodyForm]
  return component === rule.part ? undefined : rule[slot]
}

/** `Slide` の欄に置けない部品を置いたときの違反。 */
export function slideFieldFault(
  slot: SlideSlot,
  component: string,
): SlideStructureFaultKind | "misplaced-component" | undefined {
  if (component === "Slide" || component === "Report") {
    return "misplaced-component"
  }
  switch (slot) {
    case "slide-visual":
      return PROSE_COMPONENTS.has(component) ? "slide-visual-prose" : undefined
    case "slide-text":
      return component === "Paragraph" ? undefined : "slide-text-not-paragraph"
    case "slide-details":
      return undefined
  }
}

/** `Slide` の参照の欄を、描く順（visual → text → details）に並べる。 */
export function slideReferences(
  props: Readonly<Record<string, unknown>>,
  base: string,
): readonly { readonly slot: SlideSlot; readonly id: string; readonly pointer: string }[] {
  const { visual, text, details } = props
  return [
    ...(typeof visual === "string"
      ? [{ slot: "slide-visual" as const, id: visual, pointer: `${base}/visual` }]
      : []),
    ...(typeof text === "string"
      ? [{ slot: "slide-text" as const, id: text, pointer: `${base}/text` }]
      : []),
    ...(Array.isArray(details)
      ? details.flatMap((id: unknown, position) =>
          typeof id === "string"
            ? [
                {
                  slot: "slide-details" as const,
                  id,
                  pointer: `${base}/details/${String(position)}`,
                },
              ]
            : [],
        )
      : []),
  ]
}

/** `visual` と `text` の両方が無い `Slide` の違反。 */
export function slideBodyFaults(
  part: { readonly component?: string; readonly props: Readonly<Record<string, unknown>> },
  index: number,
): readonly { readonly kind: "slide-without-body"; readonly pointer: string }[] {
  const { visual, text } = part.props
  return part.component === "Slide" && typeof visual !== "string" && typeof text !== "string"
    ? [{ kind: "slide-without-body", pointer: `/components/${String(index)}` }]
    : []
}

/** `slides` では、理由の文が `Section`・`Report.figure` を名指す違反に、スライドの語の理由を載せる。 */
export function withSlidesReason<Fault extends { readonly kind: string }>(
  fault: Fault,
): Fault | (Fault & { readonly reason: string }) {
  const reason = SLIDES_REASONS.get(fault.kind)
  return reason === undefined ? fault : { ...fault, reason }
}

export const SLIDE_STRUCTURE_FAULT_REASONS = {
  "report-child-not-slide": "Report.children には Slide の id だけを置く",
  "supports-not-slide": "checks の supports には Slide の id だけを置く",
  "slide-without-body": "Slide には visual か text の少なくとも一方を書く",
  "slide-text-not-paragraph": "Slide の text には Paragraph の id を置く",
  "slide-visual-prose":
    "Slide の visual には図か表の部品を置く（Paragraph・Markdown の文は text か details に置く）",
} as const satisfies Record<SlideStructureFaultKind, string>

const SLIDES_REASONS: ReadonlyMap<string, string> = new Map([
  ["supports-undefined", "参照先の id の部品が無い（checks の supports には Slide の id を書く）"],
  [
    "unreferenced-image",
    "どこからも参照されない画像の部品（このままでは描かれない）。その部品の id を Slide の visual か details に書く",
  ],
  [
    "shared-reference",
    "同じ部品をほかの欄でも参照している（参照した場所ごとに描かれて二重に出る）。1つの部品は1か所からだけ参照する",
  ],
])

const PROSE_COMPONENTS: ReadonlySet<string> = new Set(["Paragraph", "Markdown"])

const SECTIONS_COMPONENT_NAMES = Object.keys(REPORT_COMPONENT_SCHEMAS)

const WRITABLE_COMPONENT_NAMES = {
  sections: new Set(SECTIONS_COMPONENT_NAMES),
  slides: new Set([...SECTIONS_COMPONENT_NAMES.filter((name) => name !== "Section"), "Slide"]),
} as const satisfies Record<ReportBodyForm, ReadonlySet<string>>

const BODY_PART_RULES = {
  sections: {
    part: "Section",
    "report-child": "report-child-not-section",
    supports: "supports-not-section",
  },
  slides: {
    part: "Slide",
    "report-child": "report-child-not-slide",
    supports: "supports-not-slide",
  },
} as const satisfies Record<
  ReportBodyForm,
  { readonly part: string } & Record<"report-child" | "supports", BodyPartFaultKind>
>
