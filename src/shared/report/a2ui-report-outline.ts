// `report` の `a2ui` の版の部品の一覧を、節と内容部品の ID の並びにたどる。

import { type A2uiReportComponent, LEAF_COMPONENT_KINDS } from "./a2ui-report-catalog.ts"

/** 根の部品の ID（A2UI の仕様が根を `root` と決めている）。 */
export const A2UI_ROOT_ID = "root"

export type A2uiReportPart<Component extends A2uiReportComponent["component"]> = Extract<
  A2uiReportComponent,
  { readonly component: Component }
>

/**
 * 根の子 1 つが写る節。`Section` と `Slide` は見出しつきの節、それ以外は見出しの無いセクションになる。
 * `leafIds` は節に並ぶ内容部品の ID で、`Section`・`Slide` と配置の部品の中へ降りて並び順に平らにしたもの。
 */
export type A2uiOutlineSection =
  | {
      readonly kind: "section"
      readonly componentId: string
      readonly heading: string
      readonly leafIds: readonly string[]
    }
  | { readonly kind: "loose"; readonly componentId: string; readonly leafIds: readonly string[] }

/** 部品の ID → 部品。同じ ID が 2 つ以上あれば最初のもの。 */
export function a2uiPartsById(
  components: readonly A2uiReportComponent[],
): ReadonlyMap<string, A2uiReportComponent> {
  const byId = new Map<string, A2uiReportComponent>()
  for (const part of components) {
    if (!byId.has(part.id)) {
      byId.set(part.id, part)
    }
  }
  return byId
}

/**
 * 根の子を並び順に節へ写す。辿れない参照は飛ばし、内容部品の残らない `Section` 以外の子は節にしない。
 * 入れ子の `Section` と配置の部品の中の内容部品は、外側の節へ並び順に平らに入れる。
 */
export function a2uiOutlineSections(
  root: A2uiReportPart<"Report">,
  byId: ReadonlyMap<string, A2uiReportComponent>,
): readonly A2uiOutlineSection[] {
  return root.children.flatMap((id): readonly A2uiOutlineSection[] => {
    const child = byId.get(id)
    if (child === undefined) {
      return []
    }
    const leafIds = a2uiLeafIds([id], byId)
    if (child.component === "Section" || child.component === "Slide") {
      return [{ kind: "section", componentId: id, heading: child.heading, leafIds }]
    }
    return leafIds.length === 0 ? [] : [{ kind: "loose", componentId: id, leafIds }]
  })
}

/** ID の並びの先の内容部品の ID を並び順に集める。`Section` と配置の部品は中へ降り、根と辿った ID は二度たどらない。 */
export function a2uiLeafIds(
  ids: readonly string[],
  byId: ReadonlyMap<string, A2uiReportComponent>,
): readonly string[] {
  return leafIdsOf(ids, byId, new Set([A2UI_ROOT_ID]))
}

/**
 * 根から子の参照をたどって届く部品の ID（根を含む）。根の `Report` が無ければ空。
 * `figure` と `retrospective.blocks` の参照はたどらない。
 */
export function a2uiReachableIds(
  byId: ReadonlyMap<string, A2uiReportComponent>,
): ReadonlySet<string> {
  const root = byId.get(A2UI_ROOT_ID)
  return root?.component === "Report"
    ? reachableFrom(root.children, byId, new Set([A2UI_ROOT_ID]))
    : new Set()
}

/** 部品が子として参照する ID。内容部品と `ChoicePicker`・`Divider` は持たない。`Slide` は見せる並びのあとに畳む並び。 */
export function a2uiChildIds(part: A2uiReportComponent): readonly string[] {
  switch (part.component) {
    case "Section":
    case "Row":
    case "Column":
    case "Grid":
      return part.children
    case "Slide": {
      const runs = a2uiSlideRuns(part)
      return [...runs.shown, ...runs.folded]
    }
    case "Card":
      return [part.child]
    case "Tabs":
      return part.tabs.map((tab) => tab.child)
    default:
      return []
  }
}

/** スライドの中の並び。`shown` は見せる並び（`visual` → `text`）、`folded` は末尾に畳む並び（`details`）。 */
export function a2uiSlideRuns(slide: A2uiReportPart<"Slide">): {
  readonly shown: readonly string[]
  readonly folded: readonly string[]
} {
  return {
    shown: [slide.visual, slide.text].filter((id) => id !== undefined),
    folded: slide.details ?? [],
  }
}

/** 内容部品なら写す先の塊の `kind`、内容部品でなければ undefined。 */
export function a2uiLeafKind(part: A2uiReportComponent): string | undefined {
  return LEAF_KINDS.get(part.component)
}

const LEAF_KINDS: ReadonlyMap<string, string> = new Map(Object.entries(LEAF_COMPONENT_KINDS))

function leafIdsOf(
  ids: readonly string[],
  byId: ReadonlyMap<string, A2uiReportComponent>,
  visited: ReadonlySet<string>,
): readonly string[] {
  let seen = visited
  return ids.flatMap((id) => {
    const part = byId.get(id)
    if (part === undefined || seen.has(id)) {
      return []
    }
    seen = new Set([...seen, id])
    return a2uiLeafKind(part) === undefined ? leafIdsOf(a2uiChildIds(part), byId, seen) : [id]
  })
}

function reachableFrom(
  ids: readonly string[],
  byId: ReadonlyMap<string, A2uiReportComponent>,
  reached: ReadonlySet<string>,
): ReadonlySet<string> {
  return ids.reduce((acc, id) => {
    const part = byId.get(id)
    return part === undefined || acc.has(id)
      ? acc
      : reachableFrom(a2uiChildIds(part), byId, new Set([...acc, id]))
  }, reached)
}
