import { resolveHex, resolveHexOver } from "./theme-color.ts"

/**
 * mermaid の `themeVariables` をページの色のトークンから作る。`base` だけが差せて、値は hex しか受け取らない。
 */
export function resolveThemeVariables(
  node: HTMLElement,
): Readonly<Record<string, string | boolean>> {
  const hex = (property: string): string => recordToken(property, resolveHex(node, property))
  const hexOnSurface = (property: string): string => hexOverSurface(node, property)
  return {
    darkMode: true,
    background: hex("--surface"),
    primaryColor: hexOnSurface("--surface-raised"),
    primaryTextColor: hex("--ink"),
    textColor: hex("--ink"),
    primaryBorderColor: hexOnSurface("--rule-soft"),
    lineColor: hexOnSurface("--ink-quiet"),
    arrowheadColor: hexOnSurface("--ink-quiet"),
    dropShadow: "none",
    useGradient: false,
    clusterBkg: hex("--surface"),
    clusterBorder: hexOnSurface("--rule-quiet"),
    noteBkgColor: hex("--surface-accent"),
    noteTextColor: hex("--ink"),
    fontFamily: getComputedStyle(node).fontFamily,
  }
}

/**
 * ソースの中の `var(--…)` を hex にする。mermaid の `classDef` / `linkStyle` は色の値を hex でしか受け取れない。
 */
export function resolveTokens(code: string, node: HTMLElement): string {
  return code.replace(/var\((--[\w-]+)\)/g, (_, property: string) => hexOverSurface(node, property))
}

/** テーマが変わったとき、解いた hex とトークンの対応と、画面の色の固定を空にする。 */
export function forgetTokens(): void {
  tokenOfHex.clear()
  pinScreenTokens()
}

/**
 * 差した SVG の `<style>` の文と色の属性にある、対応のある hex を `var(--トークン, #hex)` で書き、画面の色の固定を書き直す。
 * 印刷では紙の明るいトークンが効く。画面は固定が描いたときの hex に戻すので、今と同じ色になる。
 * 書き出しの写しはこの文字列をそのまま持ち、書き出した文書の明暗のトークンで解ける。
 * 1つのトークンが2つの hex に解けたときは、固定する1つ目の hex だけを var で書く（2つ目を var で書くと画面の色が1つ目に替わる）。
 */
export function writeTokenColors(node: HTMLPreElement): void {
  const pinned = pinnedHexOfToken()
  const write = (text: string): string =>
    text.replace(COLOR, (color) => {
      const hex = hexOf(color)
      const token = tokenOfHex.get(hex)
      return token === undefined || pinned.get(token) !== hex ? color : `var(${token}, ${color})`
    })
  for (const style of node.querySelectorAll("style")) {
    style.textContent = write(style.textContent)
  }
  for (const attribute of COLOR_ATTRIBUTES) {
    for (const target of node.querySelectorAll(`[${attribute}]`)) {
      target.setAttribute(attribute, write(target.getAttribute(attribute) ?? ""))
    }
  }
  pinScreenTokens()
}

/**
 * テーマ変数で決まらない箱とエッジラベルの見た目を決める `themeCSS`。
 * 拡大の面は図を画像にして開き、ページのカスタムプロパティを読めないので、色と角は値に解いて書く。
 * シーケンス図の参加者の箱は `filter` を属性で付けるので、`dropShadow` を外しても影が残る。
 * エッジラベルは地の矩形を持たず、字の縁取りで線と分ける（群の地の上でも矩形が浮かない）。
 * 字は 16px のまま（`figure-caption.md` の文字 12px の下限）。
 */
export function figureThemeCss(node: HTMLElement): string {
  const radius = getComputedStyle(node).getPropertyValue("--radius-md").trim()
  const soft = hexOverSurface(node, "--ink-soft")
  return [
    "rect, polygon, circle, ellipse, path { filter: none; }",
    `.node rect, .node .label-container, rect.actor { rx: ${radius}; ry: ${radius}; }`,
    ".edgeLabel, .edgeLabel p, .edgeLabel span, .labelBkg { background-color: transparent; }",
    // 状態遷移の span.edgeLabel は mermaid の `.label div .edgeLabel`（詳細度が上）が色を決めるので、同じ詳細度で後に並べる
    `.edgeLabel span, .label div .edgeLabel { color: ${soft}; -webkit-text-stroke: 5px ${recordToken("--surface", resolveHex(node, "--surface"))}; paint-order: stroke fill; }`,
    `.messageText { fill: ${soft}; }`,
  ].join("\n")
}

/**
 * 解いた hex と元のトークンの対応。差した SVG の色をトークンの参照で書くのに使う。
 * 同じ hex に複数のトークンが当たれば先に解いたほうを採る。
 */
const tokenOfHex = new Map<string, string>()

const COLOR = /#[0-9a-f]{6}\b|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/gi
const COLOR_ATTRIBUTES = ["fill", "stroke", "style"] as const
const SCREEN_PIN_ATTRIBUTE = "data-mermaid-token-pin"

/**
 * 画面の図の中のトークンを、描いたときに解いた hex に固定する。
 * 透けるトークン（`--surface-raised`・`--ink-quiet` など）は地に重ねた hex で描いているので、var のまま解くと重なる所（矢じりの根元・線の交点）の色が変わる。
 * `pre` ではなく中の SVG に置くのは、`resolveThemeVariables` が `pre` で読むトークンを固定しないため（固定すると色の変更を見落とす）。
 * 切り離した書き出しの写しには `body` が無く当たらないので、書き出しには入らない。
 */
function pinScreenTokens(): void {
  const declarations = [...pinnedHexOfToken()].map(([token, hex]) => `${token}: ${hex};`).join(" ")
  screenPinStyle().textContent =
    declarations === "" ? "" : `@media screen { body pre.mermaid svg { ${declarations} } }`
}

/** 固定を書く head の `<style>`。文書に1つ。 */
function screenPinStyle(): HTMLStyleElement {
  const existing = document.head.querySelector(`style[${SCREEN_PIN_ATTRIBUTE}]`)
  if (existing instanceof HTMLStyleElement) {
    return existing
  }
  const created = document.createElement("style")
  created.setAttribute(SCREEN_PIN_ATTRIBUTE, "")
  document.head.append(created)
  return created
}

function pinnedHexOfToken(): ReadonlyMap<string, string> {
  const pinned = new Map<string, string>()
  for (const [hex, token] of tokenOfHex) {
    if (!pinned.has(token)) {
      pinned.set(token, hex)
    }
  }
  return pinned
}

/** 色の表記を小文字の `#rrggbb` にする。`<style>` の文は mermaid の通ったあと `rgb(r, g, b)` で並ぶことがある。 */
function hexOf(color: string): string {
  if (color.startsWith("#")) {
    return color.toLowerCase()
  }
  const channels = color.match(/\d+/g) ?? []
  return `#${channels.map((value) => Number(value).toString(16).padStart(2, "0")).join("")}`
}

function recordToken(property: string, hex: string): string {
  const key = hex.toLowerCase()
  if (!tokenOfHex.has(key)) {
    tokenOfHex.set(key, property)
  }
  return hex
}

function hexOverSurface(node: HTMLElement, property: string): string {
  return recordToken(property, resolveHexOver(node, property, "--surface"))
}
