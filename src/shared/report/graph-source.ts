// `graph` の塊の `source`（1行1項目の文字の記法）を、ノードの並びとエッジの並びに読む。

export type GraphNodeShape = "box" | "round" | "decision"

export type GraphChange = "unchanged" | "added" | "removed" | "changed"

const CHANGE_MARKS = [
  ["+ ", "added"],
  ["- ", "removed"],
  ["~ ", "changed"],
] as const satisfies readonly (readonly [string, GraphChange])[]

/** 行末の ` @a`〜` @e` で付ける色の意味の目印。`none` は付けていない。 */
export type GraphTone = "none" | "a" | "b" | "c" | "d" | "e"

const TONE_SUFFIX = /\s@([a-e])$/

export type GraphSourceNode = {
  readonly name: string
  readonly shape: GraphNodeShape
  /** ノードだけの行に付いた印。エッジの行の印は端のノードに掛けない。 */
  readonly change: GraphChange
  /** ノードだけの行に付いた色の目印。エッジの行の目印は端のノードに掛けない。 */
  readonly tone: GraphTone
  /** ノードだけの行に `名前 | 説明` で書いた説明。`\n` で改行した行を実際の改行でつなぐ（3行まで）。無ければ空。 */
  readonly note: string
}

/** `from` と `to` は `nodes` の添字。 */
export type GraphSourceEdge = {
  readonly from: number
  readonly to: number
  readonly label: string
  readonly change: GraphChange
  readonly tone: GraphTone
  /** `-.>` で書いた点線のエッジ。 */
  readonly dashed: boolean
  /** `A <- B` で書いた戻り道（`from` が B、`to` が A）。 */
  readonly returns: boolean
}

/**
 * 囲み（`[群の名]` 〜 `[]`）。`nodes` は `GraphSourceReading.nodes` の添字で、直に書いたノードだけ。
 * 入れ子は2階層まで。`inner` は直に入れた囲みの `GraphSourceReading.groups` の添字（内側が先に閉じるので外側より小さい）。
 */
export type GraphSourceGroup = {
  readonly name: string
  readonly nodes: readonly number[]
  readonly inner: readonly number[]
  readonly tone: GraphTone
}

export type GraphSourceReading = {
  readonly nodes: readonly GraphSourceNode[]
  readonly edges: readonly GraphSourceEdge[]
  readonly groups: readonly GraphSourceGroup[]
  /** 読めなかった行の、1始まりの行番号（空行も数える）。 */
  readonly brokenLines: readonly number[]
}

const GROUP_DEPTH_LIMIT = 2

const NOTE_LINE_LIMIT = 3

const NOTE_BREAK = "\\n"

/** 実線（`->`）・点線（`-.>`）・戻り道（`<-`）の矢印。分けると演算子も配列に残る。 */
const ARROW_OR_DASHED = /(-\.>|->|<-)/

const RETURN_ARROW = "<-"

/** `-` や `=>` だけの語。矢印を書き損じた行をノードの宣言と読まないために弾く。 */
const STRAY_ARROW = /(?:^|\s)(?:-+>?|=+>|→)(?:\s|$)/

/** ファイルのパス（直前の語が `.` か `/` を含む）の直後の `:77`・`:77-80`・`:77:3`。この `:` はラベルの区切りにしない。 */
const PATH_LINE = /(?<=[./][^\s:]*):\d+(?:[-:]\d+)?(?!\w)/g

/** 時刻（`02:00`・`02:00:30`）。この `:` もラベルの区切りにしない。 */
const CLOCK_TIME = /(?<!\d)\d{2}(?::\d{2})+(?!\d)/g

type ParsedName = {
  readonly name: string
  readonly shape: GraphNodeShape
  /** 包み（`(…)`・`{…}`）で書かれた名前。 */
  readonly wrapped: boolean
}

type ParsedLine =
  | { readonly kind: "blank" }
  | { readonly kind: "broken" }
  | { readonly kind: "group-open"; readonly name: string; readonly tone: GraphTone }
  | { readonly kind: "group-close" }
  | {
      readonly kind: "item"
      readonly names: readonly ParsedName[]
      readonly label: string
      readonly change: GraphChange
      readonly tone: GraphTone
      readonly dashed: boolean
      readonly returns: boolean
      readonly note: string
      /** `識別子: 表示名` の行の表示名。別名の宣言でなければ空。 */
      readonly display: string
    }

const NO_IDENTIFIERS: ReadonlySet<string> = new Set()

const MERMAID_DECLARATION = /^([A-Za-z0-9_]+)\[("?)([^\]"]+)\2\]$/

const MERMAID_ARROW = /^(.*?)\s*-->(?:\|([^|]*)\|)?\s*(.*)$/

type MermaidReading = {
  readonly text: string
  /** mermaid の記法を読み替えた行の、1始まりの行番号。 */
  readonly lines: readonly number[]
}

export function mermaidNotationLines(source: string): readonly number[] {
  return readMermaidNotation(source).lines
}

export function readGraphSource(rawSource: string): GraphSourceReading {
  const rows = readMermaidNotation(rawSource).text.split("\n")
  const identifiers = aliasableNames(rows)
  // 別名はここに溜め、ノードは識別子のまま結んで、最後に表示名へ置き換える。
  const displays = new Map<string, string>()
  const nodes: GraphSourceNode[] = []
  const wrappedNames = new Set<string>()
  const edges: GraphSourceEdge[] = []
  const brokenLines: number[] = []
  const indexOf = (parsed: ParsedName): number => {
    const found = nodes.findIndex((node) => node.name === parsed.name)
    if (found < 0) {
      nodes.push({
        name: parsed.name,
        shape: parsed.shape,
        change: "unchanged",
        tone: "none",
        note: "",
      })
    } else if (parsed.wrapped && !wrappedNames.has(parsed.name)) {
      nodes[found] = {
        name: parsed.name,
        shape: parsed.shape,
        change: nodes[found]?.change ?? "unchanged",
        tone: nodes[found]?.tone ?? "none",
        note: nodes[found]?.note ?? "",
      }
    }
    if (parsed.wrapped) {
      wrappedNames.add(parsed.name)
    }
    return found < 0 ? nodes.length - 1 : found
  }
  const groups: GraphSourceGroup[] = []
  const groupOf = new Map<string, number>()
  const stack: OpenGroup[] = []
  let opened = 0
  // 3階層目以降の開きは読まずに飛ばすので、対の閉じも飛ばす。
  let skippedOpens = 0
  const finishGroup = (group: OpenGroup): void => {
    if (group.members.length === 0 && group.inner.length === 0) {
      return
    }
    groups.push({
      name: group.name,
      nodes: group.members,
      inner: group.inner,
      tone: group.tone,
    })
    stack.at(-1)?.inner.push(groups.length - 1)
  }
  rows.forEach((text, index) => {
    const line = parseLine(text, identifiers)
    switch (line.kind) {
      case "blank":
        return
      case "broken":
        brokenLines.push(index + 1)
        return
      case "group-open":
        if (skippedOpens > 0 || stack.length >= GROUP_DEPTH_LIMIT) {
          skippedOpens += 1
          brokenLines.push(index + 1)
          return
        }
        stack.push({
          id: opened,
          name: line.name,
          tone: line.tone,
          line: index + 1,
          members: [],
          inner: [],
        })
        opened += 1
        return
      case "group-close": {
        if (skippedOpens > 0) {
          skippedOpens -= 1
          return
        }
        const closing = stack.pop()
        if (closing === undefined) {
          brokenLines.push(index + 1)
          return
        }
        if (closing.members.length === 0 && closing.inner.length === 0) {
          brokenLines.push(closing.line)
          return
        }
        finishGroup(closing)
        return
      }
      case "item": {
        const current = stack.at(-1)
        const owner = current?.id ?? -1
        const ownedElsewhere = (name: string): boolean => (groupOf.get(name) ?? owner) !== owner
        // ノードだけの行は所属の宣言なので、別の群の箱は書けない。エッジの端には書ける。
        if (
          current !== undefined &&
          line.names.length === 1 &&
          line.names.some(({ name }) => ownedElsewhere(name))
        ) {
          brokenLines.push(index + 1)
          return
        }
        const claim = (): void => {
          if (current === undefined) {
            return
          }
          for (const { name } of line.names) {
            const at = nodes.findIndex((node) => node.name === name)
            if (!ownedElsewhere(name) && !current.members.includes(at)) {
              current.members.push(at)
              groupOf.set(name, owner)
            }
          }
        }
        const [only] = line.names
        if (only !== undefined && line.display !== "") {
          if ((displays.get(only.name) ?? line.display) !== line.display) {
            brokenLines.push(index + 1)
            return
          }
          displays.set(only.name, line.display)
        }
        if (
          line.names.length === 1 &&
          only !== undefined &&
          (line.change !== "unchanged" || line.tone !== "none" || line.note !== "")
        ) {
          const earlierNode = nodes.find((node) => node.name === only.name)
          const earlier = earlierNode?.change ?? "unchanged"
          const earlierTone = earlierNode?.tone ?? "none"
          const earlierNote = earlierNode?.note ?? ""
          if (
            (earlier !== "unchanged" && line.change !== "unchanged" && earlier !== line.change) ||
            (earlierTone !== "none" && line.tone !== "none" && earlierTone !== line.tone) ||
            (earlierNote !== "" && line.note !== "" && earlierNote !== line.note)
          ) {
            brokenLines.push(index + 1)
            return
          }
          const at = indexOf(only)
          const node = nodes[at]
          if (node !== undefined) {
            nodes[at] = {
              ...node,
              change: node.change === "unchanged" ? line.change : node.change,
              tone: node.tone === "none" ? line.tone : node.tone,
              note: node.note === "" ? line.note : node.note,
            }
          }
          claim()
          return
        }
        const [left, right] = line.names.map(indexOf)
        if (left !== undefined && right !== undefined) {
          // `A <- B` は B から A へ戻るエッジ。ノードの並びは書いた順のまま、エッジの向きだけを B → A にする。
          edges.push({
            from: line.returns ? right : left,
            to: line.returns ? left : right,
            label: line.label,
            change: line.change,
            tone: line.tone,
            dashed: line.dashed,
            returns: line.returns,
          })
        }
        claim()
      }
    }
  })
  for (let unclosed = stack.pop(); unclosed !== undefined; unclosed = stack.pop()) {
    brokenLines.push(unclosed.line)
    finishGroup(unclosed)
  }
  return {
    nodes: nodes.map((node) => ({ ...node, name: displays.get(node.name) ?? node.name })),
    edges,
    groups,
    brokenLines: brokenLines.toSorted((a, b) => a - b),
  }
}

type OpenGroup = {
  readonly id: number
  readonly name: string
  readonly tone: GraphTone
  readonly line: number
  readonly members: number[]
  readonly inner: number[]
}

/** 別名を宣言できる識別子（矢印の端か、囲みの中の箱だけの行に出てくる名前）。 */
function aliasableNames(rows: readonly string[]): ReadonlySet<string> {
  const names = new Set<string>()
  let depth = 0
  for (const row of rows) {
    const line = parseLine(row, NO_IDENTIFIERS)
    switch (line.kind) {
      case "group-open":
        depth += 1
        break
      case "group-close":
        depth = Math.max(0, depth - 1)
        break
      case "item":
        if (line.names.length > 1 || depth > 0) {
          line.names.forEach(({ name }) => names.add(name))
        }
        break
      case "blank":
      case "broken":
        break
    }
  }
  return names
}

/** `identifiers` は別名を宣言できる識別子。ほかの名前の `名前: 語` は、矢印を書き損じた行と見分けられないので読めない行にする。 */
function parseLine(text: string, identifiers: ReadonlySet<string>): ParsedLine {
  const written = text.trim()
  if (written === "") {
    return { kind: "blank" }
  }
  const toneMatch = TONE_SUFFIX.exec(written)
  const tone = toneToken(toneMatch?.[1] ?? "")
  const trimmed = toneMatch === null ? written : written.slice(0, toneMatch.index).trim()
  // 色の目印は行末の1つだけ。名前やラベルの中の ` @` は読めない行にする。
  if (trimmed === "[]") {
    return tone === "none" ? { kind: "group-close" } : { kind: "broken" }
  }
  if (/\s@/.test(trimmed)) {
    return { kind: "broken" }
  }
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const name = trimmed.slice(1, -1).trim()
    return name === "" ||
      /[[\]]/.test(name) ||
      labelColonAt(name) >= 0 ||
      ARROW_OR_DASHED.test(name)
      ? { kind: "broken" }
      : { kind: "group-open", name, tone }
  }
  const mark = CHANGE_MARKS.find(([prefix]) => trimmed.startsWith(prefix))
  const change = mark?.[1] ?? "unchanged"
  const line = mark === undefined ? trimmed : trimmed.slice(mark[0].length).trim()
  const parts = line.split(ARROW_OR_DASHED)
  if (parts.length === 1) {
    const [nameText = "", ...noteParts] = line.split("|")
    const noteText = noteParts[0]?.trim() ?? ""
    const noteLines = noteText.split(NOTE_BREAK).map((part) => part.trim())
    const alias = parseAlias(nameText, identifiers)
    const name = alias?.name ?? parseName(nameText)
    if (
      name !== undefined &&
      noteParts.length === 1 &&
      (noteLines.length > NOTE_LINE_LIMIT || (noteLines.length > 1 && noteLines.includes("")))
    ) {
      return { kind: "broken" }
    }
    const note = noteLines.join("\n")
    return name === undefined || noteParts.length > 1 || (noteParts.length === 1 && note === "")
      ? { kind: "broken" }
      : {
          kind: "item",
          names: [name],
          label: "",
          change,
          tone,
          dashed: false,
          returns: false,
          note,
          display: alias?.display ?? "",
        }
  }
  const [left, arrow, right] = parts
  if (parts.length !== 3 || left === undefined || right === undefined) {
    return { kind: "broken" }
  }
  const colon = labelColonAt(right)
  const target = colon < 0 ? right : right.slice(0, colon)
  const label = colon < 0 ? "" : right.slice(colon + 1).trim()
  // 説明の `|` はノードだけの行のもの。エッジの端の名前には書けない（ラベルの `|` は文字として通す）。
  const from = left.includes("|") ? undefined : parseName(left)
  const to = target.includes("|") ? undefined : parseName(target)
  if (from === undefined || to === undefined) {
    return { kind: "broken" }
  }
  const returns = arrow === RETURN_ARROW
  return {
    kind: "item",
    names: [from, to],
    label,
    change,
    tone,
    dashed: arrow === "-.>",
    returns,
    note: "",
    display: "",
  }
}

/** `識別子: 表示名`。表示名の包み（`(…)`・`{…}`）はノードの形になる。 */
function parseAlias(
  text: string,
  identifiers: ReadonlySet<string>,
): { readonly name: ParsedName; readonly display: string } | undefined {
  const colon = labelColonAt(text)
  const identifier = colon < 0 ? undefined : parseName(text.slice(0, colon))
  const written = text.slice(colon + 1).trim()
  const shown = unwrap(written)
  if (
    identifier === undefined ||
    !identifiers.has(identifier.name) ||
    shown.name === "" ||
    STRAY_ARROW.test(written)
  ) {
    return undefined
  }
  return {
    name: shown.wrapped ? { ...shown, name: identifier.name } : identifier,
    display: shown.name,
  }
}

function toneToken(letter: string): GraphTone {
  switch (letter) {
    case "a":
    case "b":
    case "c":
    case "d":
    case "e":
      return letter
    default:
      return "none"
  }
}

function parseName(text: string): ParsedName | undefined {
  const trimmed = text.trim()
  if (labelColonAt(trimmed) >= 0 || STRAY_ARROW.test(trimmed)) {
    return undefined
  }
  const name = unwrap(trimmed)
  return name.name === "" ? undefined : name
}

function labelColonAt(text: string): number {
  return text.replace(PATH_LINE, withoutColons).replace(CLOCK_TIME, withoutColons).indexOf(":")
}

function withoutColons(text: string): string {
  return text.replaceAll(":", " ")
}

function unwrap(text: string): ParsedName {
  if (text.startsWith("(") && text.endsWith(")")) {
    return { name: text.slice(1, -1).trim(), shape: "round", wrapped: true }
  }
  if (text.startsWith("{") && text.endsWith("}")) {
    return { name: text.slice(1, -1).trim(), shape: "decision", wrapped: true }
  }
  return { name: text, shape: "box", wrapped: false }
}

/**
 * mermaid の `-->`・`-->|語|`・`id[名前]` を Graph の記法へ読み替える（行数は変えない）。
 * flowchart 以外の書き方・`A --> B --> C` のような連鎖は読み替えず、そのまま読めない行になる。
 */
function readMermaidNotation(source: string): MermaidReading {
  const rows = source.split("\n").map((text) => splitDecoration(text.trim()))
  const names = new Map<string, string>()
  for (const { core } of rows) {
    if (!isMermaidCore(core)) {
      continue
    }
    for (const part of core.split(/\s*-->(?:\|[^|]*\|)?\s*/)) {
      const declared = MERMAID_DECLARATION.exec(part.trim())
      if (declared?.[1] !== undefined && declared[3] !== undefined) {
        names.set(declared[1], declared[3].trim())
      }
    }
  }
  const nameOf = (part: string): string => {
    const trimmed = part.trim()
    const declared = MERMAID_DECLARATION.exec(trimmed)
    return declared?.[3]?.trim() ?? names.get(trimmed) ?? trimmed
  }
  const lines: number[] = []
  const text = rows
    .map(({ prefix, core, suffix }, index) => {
      if (!isMermaidCore(core)) {
        return `${prefix}${core}${suffix}`
      }
      const arrow = MERMAID_ARROW.exec(core)
      if (arrow === null) {
        lines.push(index + 1)
        return `${prefix}${nameOf(core)}${suffix}`
      }
      const [, left = "", label = "", right = ""] = arrow
      if (right.includes("-->")) {
        return `${prefix}${core}${suffix}`
      }
      lines.push(index + 1)
      const written = label.trim() === "" ? "" : `: ${label.trim()}`
      return `${prefix}${nameOf(left)} -> ${nameOf(right)}${written}${suffix}`
    })
    .join("\n")
  return { text, lines }
}

function isMermaidCore(core: string): boolean {
  return core.includes("-->") || MERMAID_DECLARATION.test(core)
}

/** 行頭の変更の印と行末の色の目印を分ける（読み替えの対象は間の `core`）。 */
function splitDecoration(written: string): {
  readonly prefix: string
  readonly core: string
  readonly suffix: string
} {
  const toneMatch = TONE_SUFFIX.exec(written)
  const body = toneMatch === null ? written : written.slice(0, toneMatch.index).trim()
  const suffix = toneMatch === null ? "" : ` @${toneMatch[1] ?? ""}`
  const mark = CHANGE_MARKS.find(([markPrefix]) => body.startsWith(markPrefix))
  return mark === undefined
    ? { prefix: "", core: body, suffix }
    : { prefix: mark[0], core: body.slice(mark[0].length).trim(), suffix }
}
