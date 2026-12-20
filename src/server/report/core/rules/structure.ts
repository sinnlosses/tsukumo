// `report` の `a2ui` の版で受けた部品の一覧の、スキーマで言えない構造の規約の検査の家族。違反の型・検出・差し戻し文を持つ。
// 部品の props の文面は読まず、ID・`component`・参照の欄と、主役の欄に置いた `Claims` の問いの有無だけを見る。

import { isPlainObject } from "remeda"

import {
  FIGURE_COMPONENTS,
  LEAF_COMPONENT_KINDS,
} from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiExpressionFault } from "../../../../shared/report/report-expression-slot.ts"
import type { ToolErrorField } from "../../../../shared/report/tool-error-field.ts"
import type { ReportBodyForm } from "../../../../shared/session/session-default.ts"
import { expressionFaults } from "./expression-structure.ts"
import { favorOptionsFaults, type FavorOptionsFaultKind } from "./favor-option-fault.ts"
import { figureClaimsFault, type FigureClaimsFaultKind } from "./figure-claims-fault.ts"
import {
  keyFigureConditionsFaults,
  type KeyFigureConditionsFaultKind,
} from "./key-figure-condition-fault.ts"
import { keyFigureTargetFaults, type KeyFigureTargetFaultKind } from "./key-figure-target-fault.ts"
import {
  bodyPartFault,
  isWritableComponent,
  SLIDE_STRUCTURE_FAULT_REASONS,
  slideBodyFaults,
  slideFieldFault,
  slideReferences,
  type SlideSlot,
  type SlideStructureFaultKind,
  withSlidesReason,
} from "./slide-structure-fault.ts"

export type A2uiStructureFaultKind =
  | SlideStructureFaultKind
  | "unknown-component"
  | "duplicate-id"
  | "missing-root"
  | "root-not-report"
  | "undefined-reference"
  | "supports-undefined"
  | FavorOptionsFaultKind
  | KeyFigureConditionsFaultKind
  | KeyFigureTargetFaultKind
  | "report-child-not-section"
  | "nested-section"
  | "misplaced-component"
  | "deep-layout"
  | "memo-without-owner"
  | "figure-not-figure-part"
  | FigureClaimsFaultKind
  | "supports-not-section"
  | "unreferenced-component"
  | "unreferenced-image"
  | "shared-reference"

/**
 * 違反 1 つ。`pointer` は引数の根からの JSON Pointer（`/components/2/children/0`）。
 * 式まわりの違反と、`slides` で理由の文を替える違反は、理由の文を `reason` に持つ。
 */
export type A2uiStructureFault =
  | {
      readonly kind: A2uiStructureFaultKind
      readonly pointer: string
    }
  | {
      readonly kind: A2uiStructureFaultKind
      readonly pointer: string
      readonly reason: string
    }
  | A2uiExpressionFault

/** 構造の規約の判定。`rejected` の `text` はそのまま `report` の戻り値になる。 */
export type A2uiStructureVerdict =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly text: string }

/** 違反を記録の落ちた欄の形にする。欄名は JSON Pointer の段を `.` でつなぎ、添字を `n` に畳む（`components.n.children.n`）。 */
export function a2uiStructureFaultField(fault: A2uiStructureFault): ToolErrorField {
  return {
    field: fault.pointer
      .split("/")
      .slice(1)
      .map((step) => (/^\d+$/.test(step) ? "n" : step))
      .join("."),
    code: fault.kind,
  }
}

/**
 * 違反 1 つを A2UI の `VALIDATION_FAILED` のエラーのメッセージ 1 行（JSON）にする。
 * 理由は種類ごとの固定の文を載せ、書き手の ID・文面は写さない。
 * 式まわりの違反だけは、式の名前と位置を入れた理由を載せる。
 */
export function a2uiStructureFaultMessage(fault: A2uiStructureFault): string {
  return JSON.stringify({
    version: A2UI_VERSION,
    error: {
      code: "VALIDATION_FAILED",
      surfaceId: A2UI_REPORT_SURFACE_ID,
      path: fault.pointer,
      message: "reason" in fault ? fault.reason : structureFaultReason(fault),
    },
  })
}

/**
 * 部品の一覧を `root` から参照で辿り、構造の規約の違反を並べる。違反が無ければ空。
 * 違反のある参照の先も辿るので、1 つの誤りが辿れない部品の違反を連れて出ることはない。
 */
export function a2uiStructureFaults(
  components: readonly unknown[],
  reportBodyForm: ReportBodyForm,
): readonly A2uiStructureFault[] {
  const parts = components.map(partOf)
  const faults: A2uiStructureFault[] = []
  const indexById = new Map<string, number>()
  parts.forEach((part, index) => {
    if (part.component === undefined || !isWritableComponent(part.component, reportBodyForm)) {
      faults.push({ kind: "unknown-component", pointer: `/components/${String(index)}/component` })
    }
    faults.push(...keyFigureTargetFaults(part.props, index))
    if (part.id === undefined) {
      return
    }
    if (indexById.has(part.id)) {
      faults.push({ kind: "duplicate-id", pointer: `/components/${String(index)}/id` })
      return
    }
    indexById.set(part.id, index)
  })

  const rootIndex = indexById.get(ROOT_ID)
  const reached = new Set<number>()
  if (rootIndex === undefined) {
    faults.push({ kind: "missing-root", pointer: "/components" })
  } else if (parts[rootIndex]?.component !== "Report") {
    faults.push({ kind: "root-not-report", pointer: `/components/${String(rootIndex)}/component` })
  } else {
    reached.add(rootIndex)
    const visit = (index: number, depth: number): void => {
      const part = parts[index]
      if (part?.component === undefined || !isWritableComponent(part.component, reportBodyForm)) {
        return
      }
      if (isBodyPart(part.component)) {
        const first = firstLeafReference(part, index, parts, indexById)
        if (first !== undefined && isMemoNote(parts[first.target])) {
          faults.push({ kind: "memo-without-owner", pointer: first.pointer })
        }
      }
      faults.push(...slideBodyFaults(part, index))
      for (const reference of referencesOf(part, index)) {
        const target = indexById.get(reference.id)
        if (target === undefined) {
          faults.push({
            kind: reference.slot === "supports" ? "supports-undefined" : "undefined-reference",
            pointer: reference.pointer,
          })
          continue
        }
        const referred = parts[target]
        const component = referred?.component
        const fault =
          referred === undefined || component === undefined
            ? undefined
            : placementFault(reference.slot, component, referred.props, depth, reportBodyForm)
        if (fault !== undefined) {
          faults.push({ kind: fault, pointer: reference.pointer })
        }
        if (reference.slot === "supports") {
          continue
        }
        // 参照された場所ごとに描かれるので、2か所目からの参照は同じ部品を二重に出す
        if (reached.has(target)) {
          faults.push({ kind: "shared-reference", pointer: reference.pointer })
        } else {
          reached.add(target)
          visit(
            target,
            component !== undefined && isContainer(component)
              ? childDepth(reference.slot, depth)
              : depth,
          )
        }
      }
    }
    visit(rootIndex, 0)
  }

  parts.forEach((part, index) => {
    const unique = part.id === undefined || indexById.get(part.id) === index
    if (unique && !reached.has(index) && index !== rootIndex) {
      faults.push({
        kind: holdsImage(part) ? "unreferenced-image" : "unreferenced-component",
        pointer: `/components/${String(index)}`,
      })
    }
  })
  if (rootIndex !== undefined && parts[rootIndex]?.component === "Report") {
    faults.push(...favorOptionsFaults(parts[rootIndex].props, rootIndex))
    faults.push(...keyFigureConditionsFaults(parts[rootIndex].props, rootIndex))
  }
  faults.push(...expressionFaults(components))
  return reportBodyForm === "slides" ? faults.map(withSlidesReason) : faults
}

/**
 * 違反が辿れない部品（`unreferenced-component`・`unreferenced-image`）だけのとき、その部品の ID を返す。違反が無いか、ほかの違反が混じるときは空。
 * 辿れない部品は描かれないので、通すときはこの ID の部品を捨てる。
 */
export function unreferencedOnlyIds(
  components: readonly unknown[],
  faults: readonly A2uiStructureFault[],
): readonly string[] {
  if (
    faults.some((fault) => !REPAIRABLE_KINDS.has(fault.kind) && !UNREFERENCED_KINDS.has(fault.kind))
  ) {
    return []
  }
  return faults
    .filter((fault) => UNREFERENCED_KINDS.has(fault.kind))
    .flatMap((fault) => {
      const id = partOf(components[Number(fault.pointer.split("/")[2])]).id
      return id === undefined ? [] : [id]
    })
}

/** 違反が、補正して通せる種類（{@link REPAIRABLE_KINDS}）だけで、1つ以上あるか。画像を持つ辿れない部品は含まない。 */
export function isRepairableOnly(faults: readonly A2uiStructureFault[]): boolean {
  return faults.length > 0 && faults.every((fault) => REPAIRABLE_KINDS.has(fault.kind))
}

export type RepairedStructure<T> = {
  readonly components: readonly T[]
  readonly reasons: readonly ("memo-without-owner" | "favor-options-without-favor")[]
}

/**
 * 節の先頭の `memo` の `Note` の `tone` を `info` に替え、`favor` の無い根の `favorOptions` を空（`undefined`）にする。
 * 辿れない部品の違反は見ず（捨てるのは呼ぶ側）、補正した理由名だけを返す。
 */
export function repairedStructure<T extends object>(
  components: readonly T[],
  faults: readonly A2uiStructureFault[],
): RepairedStructure<T> {
  const reasons: RepairedStructure<T>["reasons"][number][] = []
  let repaired = components
  if (faults.some((fault) => fault.kind === "memo-without-owner")) {
    const parts = components.map(partOf)
    const indexById = new Map<string, number>()
    parts.forEach((part, index) => {
      if (part.id !== undefined && !indexById.has(part.id)) {
        indexById.set(part.id, index)
      }
    })
    const targets = new Set(
      parts.flatMap((part, index) => {
        const first = isBodyPart(part.component)
          ? firstLeafReference(part, index, parts, indexById)
          : undefined
        return first !== undefined && isMemoNote(parts[first.target]) ? [first.target] : []
      }),
    )
    repaired = repaired.map((part, index) =>
      targets.has(index) ? { ...part, tone: "info" } : part,
    )
    reasons.push("memo-without-owner")
  }
  const favorPointers = faults
    .filter((fault) => fault.kind === "favor-options-without-favor")
    .map((fault) => Number(fault.pointer.split("/")[2]))
  if (favorPointers.length > 0) {
    repaired = repaired.map((part, index) =>
      favorPointers.includes(index) ? { ...part, favorOptions: undefined } : part,
    )
    reasons.push("favor-options-without-favor")
  }
  return { components: repaired, reasons }
}

function structureFaultReason(fault: {
  readonly kind: A2uiStructureFaultKind
  readonly pointer: string
}): string {
  return A2UI_STRUCTURE_FAULT_REASONS[fault.kind]
}

const A2UI_VERSION = "v0.9"

const A2UI_REPORT_SURFACE_ID = "report"

const A2UI_STRUCTURE_FAULT_REASONS = {
  "unknown-component": "カタログに無い部品",
  "duplicate-id": "同じ id の部品がほかにある",
  "missing-root": "id が root の Report が無い",
  "root-not-report": "id が root の部品は Report にする",
  "undefined-reference": "参照先の id の部品が無い",
  "supports-undefined": "参照先の id の部品が無い（checks の supports には Section の id を書く）",
  "favor-options-recommended": "favorOptions の recommended は1つまで",
  "favor-options-without-favor": "favorOptions は favor（お願いの本文）があるときだけ指定する",
  "key-figure-conditions-without-key-figures":
    "keyFigureConditions は keyFigures（数のカード）があるときだけ指定する",
  "key-figure-target-with-words":
    "target には value と同じ単位の数だけを書く（例: 1,000MB）。以上・以下などの語は better（up は以上、down は以下）に移す",
  "report-child-not-section": "Report.children には Section の id だけを置く",
  "nested-section": "Section の子に Section は置けない",
  "misplaced-component": "ここに置けない種類の部品",
  "deep-layout": "配置の部品の入れ子は 3 階層まで",
  "memo-without-owner":
    "セクションの先頭に tone が memo の Note は置けない（付与先が無く何も描かれない）。Paragraph などを先に置き、その後ろに Note を置く",
  "figure-not-figure-part": `Report.figure には主役の部品（${FIGURE_COMPONENTS.join("・")}）の id を置く`,
  "figure-claims-without-question":
    "Report.figure に置く Claims は全部の項目に question を書く。問いの無い主張はセクションに置く",
  "supports-not-section": "checks の supports には Section の id だけを置く",
  "unreferenced-component": "どこからも参照されない部品",
  "unreferenced-image":
    "どこからも参照されない画像の部品（このままでは描かれない）。その部品の id を Report.figure か Section の children に書く",
  "shared-reference":
    "同じ部品をほかの欄でも参照している（参照した場所ごとに描かれて二重に出る）。Report.figure に置いた図はセクションに置かず、1つの部品は1か所からだけ参照する",
  ...SLIDE_STRUCTURE_FAULT_REASONS,
} as const satisfies Record<A2uiStructureFaultKind, string>

const ROOT_ID = "root"

const UNREFERENCED_KINDS: ReadonlySet<string> = new Set([
  "unreferenced-component",
  "unreferenced-image",
] satisfies readonly A2uiStructureFaultKind[])

/** 補正して通す違反の種類。辿れない部品は捨て、ほかの2つは {@link repairedStructure} で直す。 */
const REPAIRABLE_KINDS: ReadonlySet<string> = new Set([
  "unreferenced-component",
  "memo-without-owner",
  "favor-options-without-favor",
] satisfies readonly A2uiStructureFaultKind[])

type LeafReference = { readonly pointer: string; readonly target: number }

/**
 * 節の中で最初に描かれる内容部品（配置の部品の中へ降りて並び順に数える）への参照と、その部品の位置。
 * 内容部品の前に寄せ先が無いので、これが `memo` の `Note` だと欄外注の寄せ先が無い。
 */
function firstLeafReference(
  section: ReturnType<typeof partOf>,
  sectionIndex: number,
  parts: readonly ReturnType<typeof partOf>[],
  indexById: ReadonlyMap<string, number>,
): LeafReference | undefined {
  const seen = new Set<number>([sectionIndex])
  const search = (
    owner: ReturnType<typeof partOf>,
    ownerIndex: number,
  ): LeafReference | undefined => {
    for (const reference of referencesOf(owner, ownerIndex)) {
      const target = indexById.get(reference.id)
      const component = target === undefined ? undefined : parts[target]?.component
      if (target === undefined || component === undefined || seen.has(target)) {
        continue
      }
      seen.add(target)
      if (isLeaf(component)) {
        return { pointer: reference.pointer, target }
      }
      const part = parts[target]
      const found = part !== undefined && isContainer(component) ? search(part, target) : undefined
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }
  return search(section, sectionIndex)
}

/** 先頭の内容部品が `memo` の `Note` だと付与先が無くなる、本文の1段の部品。 */
function isBodyPart(component?: string): boolean {
  return component === "Section" || component === "Slide"
}

function isMemoNote(part?: ReturnType<typeof partOf>): boolean {
  return part?.component === "Note" && part.props.tone === "memo"
}

function holdsImage(part: ReturnType<typeof partOf>): boolean {
  const { sides, options } = part.props
  return (
    part.component === "Picture" ||
    part.component === "Shots" ||
    (part.component === "Compare" &&
      Array.isArray(sides) &&
      sides.some((side: unknown) => isPlainObject(side) && side.kind === "image")) ||
    (part.component === "OptionCompare" &&
      Array.isArray(options) &&
      options.some(
        (option: unknown) =>
          isPlainObject(option) && typeof option.picture === "string" && option.picture !== "",
      ))
  )
}

const CONTAINERS: ReadonlySet<string> = new Set(["Grid", "Tabs"])

/** 配置の部品の入れ子の上限。 */
const MAX_LAYOUT_DEPTH = 3

/** 参照の欄の種類。`layout` は配置の部品の子。 */
type Slot =
  | "report-child"
  | "figure"
  | "retrospective"
  | "section-child"
  | "layout"
  | "supports"
  | SlideSlot

type Part = { readonly id?: string; readonly component?: string }

type Reference = { readonly slot: Slot; readonly id: string; readonly pointer: string }

function partOf(value: unknown): Part & { readonly props: Readonly<Record<string, unknown>> } {
  if (!isPlainObject(value)) {
    return { id: undefined, component: undefined, props: {} }
  }
  return {
    id: typeof value.id === "string" ? value.id : undefined,
    component: typeof value.component === "string" ? value.component : undefined,
    props: value,
  }
}

/** 部品が持つ参照の欄を、欄の並びどおりに並べる。 */
function referencesOf(part: ReturnType<typeof partOf>, index: number): readonly Reference[] {
  const base = `/components/${String(index)}`
  const { props } = part
  switch (part.component) {
    case "Report":
      return [
        ...idList(props.children, `${base}/children`, "report-child"),
        ...(typeof props.figure === "string"
          ? [{ slot: "figure" as const, id: props.figure, pointer: `${base}/figure` }]
          : []),
        ...(isPlainObject(props.retrospective)
          ? idList(props.retrospective.blocks, `${base}/retrospective/blocks`, "retrospective")
          : []),
        ...supportReferences(props.checks, base),
      ]
    case "Section":
      return idList(props.children, `${base}/children`, "section-child")
    case "Slide":
      return slideReferences(props, base)
    case "Grid":
      return idList(props.children, `${base}/children`, "layout")
    case "Tabs":
      return Array.isArray(props.tabs)
        ? props.tabs.flatMap((tab: unknown, tabIndex) =>
            isPlainObject(tab) && typeof tab.child === "string"
              ? [
                  {
                    slot: "layout" as const,
                    id: tab.child,
                    pointer: `${base}/tabs/${String(tabIndex)}/child`,
                  },
                ]
              : [],
          )
        : []
    default:
      return []
  }
}

/** 検証の行の `supports`（裏づける節の id）への参照。 */
function supportReferences(checks: unknown, base: string): readonly Reference[] {
  return Array.isArray(checks)
    ? checks.flatMap((check: unknown, checkIndex) =>
        isPlainObject(check)
          ? idList(check.supports, `${base}/checks/${String(checkIndex)}/supports`, "supports")
          : [],
      )
    : []
}

function idList(value: unknown, pointer: string, slot: Slot): readonly Reference[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((id: unknown, position) =>
    typeof id === "string" ? [{ slot, id, pointer: `${pointer}/${String(position)}` }] : [],
  )
}

/** 参照の欄に、参照先の種類が置けないときの違反。知らない種類は `unknown-component` で拾い済みなので見ない。 */
function placementFault(
  slot: Slot,
  component: string,
  props: Readonly<Record<string, unknown>>,
  depth: number,
  reportBodyForm: ReportBodyForm,
): A2uiStructureFaultKind | undefined {
  if (!isWritableComponent(component, reportBodyForm)) {
    return undefined
  }
  switch (slot) {
    case "report-child":
    case "supports":
      return bodyPartFault(slot, component, reportBodyForm)
    case "figure":
      if (!FIGURE_COMPONENTS.includes(component)) {
        return "figure-not-figure-part"
      }
      return component === "Claims" ? figureClaimsFault(props) : undefined
    case "slide-visual":
    case "slide-text":
    case "slide-details":
      return slideFieldFault(slot, component)
    case "retrospective":
      return isLeaf(component) ? undefined : "misplaced-component"
    case "section-child":
      if (component === "Section") {
        return "nested-section"
      }
      return component === "Report" ? "misplaced-component" : undefined
    case "layout":
      if (component === "Report" || isBodyPart(component)) {
        return "misplaced-component"
      }
      return isContainer(component) && depth >= MAX_LAYOUT_DEPTH ? "deep-layout" : undefined
  }
}

/** 配置の部品の子を読むときの深さ。節の子の配置の部品が 1 階層目。 */
function childDepth(slot: Slot, depth: number): number {
  return slot === "layout" ? depth + 1 : 1
}

function isContainer(component: string): boolean {
  return CONTAINERS.has(component)
}

function isLeaf(component: string): boolean {
  return Object.hasOwn(LEAF_COMPONENT_KINDS, component)
}
