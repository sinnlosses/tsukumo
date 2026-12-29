import { resolveHex, resolveHexOver } from "./theme-color.ts"

/** 1回の描画で SVG に焼く見た目。覚えた図を捨てるかもこの1組で決める。 */
export type FigureTheme = {
  /** mermaid の `themeVariables`。`base` だけが差せて、値は hex しか受け取らない。 */
  readonly variables: Readonly<Record<string, string | boolean>>
  /** SVG に差す `<style>` の文。規則は SVG の id で範囲を切る。 */
  readonly sheet: (svgId: string) => string
}

/**
 * `sequenceDiagram` の間隔（px）。
 * 図は器の幅と高さの上限の両方で縮むので、間隔を狭めるほど折り返しの行が増えて縦に伸び、字はかえって小さくなる。
 * 登場者4人・矢印8本で、折り返しで増える行が合わせて4行までの図が、1440x900 のスライドで幅と高さのどちらでも 12px を下回らない組にしてある。
 * `boxMargin` は渡さない（既定の 10 より詰めると、矢印の番号の丸が囲みの札と覚え書きに重なる）。
 */
export const SEQUENCE_SPACING = {
  wrap: true,
  width: 150,
  height: 32,
  actorMargin: 75,
  wrapPadding: 4,
  noteMargin: 4,
  diagramMarginX: 10,
  diagramMarginY: 2,
} as const

/**
 * 図の見た目をページの色のトークンから作る。
 * mermaid は渡さなかった色を他の色から `color-mix()` などで導くので、見える要素が参照する色は全部渡す（導いた色はトークンに戻らない）。
 * 名前を間違えた変数は mermaid が黙って捨てる。
 */
export function resolveFigureTheme(node: HTMLElement): FigureTheme {
  const hex = (property: string): string => recordToken(property, resolveHex(node, property))
  const hexOnSurface = (property: string): string => hexOverSurface(node, property)
  const surface = hex("--surface")
  const ink = hex("--ink")
  const rule = hexOnSurface("--rule-soft")
  const line = hexOnSurface("--ink-quiet")
  const soft = hexOnSurface("--ink-soft")
  const radius = getComputedStyle(node).getPropertyValue("--radius-md").trim()
  return {
    variables: {
      darkMode: true,
      background: surface,
      primaryColor: hexOnSurface("--surface-raised"),
      primaryTextColor: ink,
      textColor: ink,
      nodeTextColor: ink,
      titleColor: ink,
      primaryBorderColor: rule,
      lineColor: line,
      arrowheadColor: line,
      edgeLabelBackground: surface,
      flowchartEdgeLabelColor: soft,
      transitionLabelColor: soft,
      signalTextColor: soft,
      sequenceNumberColor: surface,
      dropShadow: "none",
      useGradient: false,
      clusterBkg: surface,
      clusterBorder: hexOnSurface("--rule-quiet"),
      noteBkgColor: hex("--surface-accent"),
      noteBorderColor: rule,
      noteTextColor: ink,
      fontFamily: getComputedStyle(node).fontFamily,
    },
    sheet: (svgId) => figureSheet(`#${svgId}`, radius, surface),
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
      const hex = color.toLowerCase()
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
 * テーマ変数で決まらない角とエッジラベルの見た目。
 * 拡大の面は図を画像にして開き、ページのカスタムプロパティを読めないので、角と色は値に解いて書く。
 * 角は rx の無い箱と、rx が 5 の箱（状態・角の丸い箱）にそろえ、高さの半分の rx（丸い端の箱）は残す。
 * エッジラベルは地の矩形を消し、字の縁取りで線と分ける（群の地の上でも矩形が浮かない）。
 * 矢印の番号の丸は縮める（mermaid の半径 12 では、矢印の 10px 下から始まる注記に重なる）。
 * mermaid は字の幅を canvas で測るので、字の組みは継いだ値（画面の `pre`・拡大の面の画像の既定）に依らず canvas と同じにする。
 */
function figureSheet(scope: string, radius: string, surface: string): string {
  return [
    `${scope} { font-size-adjust: none; text-autospace: no-autospace; letter-spacing: normal; font-kerning: auto; font-feature-settings: normal; }`,
    `${scope} g.node > rect:is(:not([rx]), [rx="5"]), ${scope} rect.actor { rx: ${radius}; ry: ${radius}; }`,
    `${scope} g.edgeLabel > rect { fill: none; stroke: none; }`,
    `${scope} g.edgeLabel > text { stroke: ${surface}; stroke-width: 5px; stroke-linejoin: round; paint-order: stroke fill; }`,
    `${scope} circle.sequenceNumberCircle { r: 9px; }`,
  ].join("\n")
}

/**
 * 解いた hex と元のトークンの対応。差した SVG の色をトークンの参照で書くのに使う。
 * 同じ hex に複数のトークンが当たれば先に解いたほうを採る。
 */
const tokenOfHex = new Map<string, string>()

const COLOR = /#[0-9a-f]{6}\b/gi
const COLOR_ATTRIBUTES = ["fill", "stroke", "style"] as const
const SCREEN_PIN_ATTRIBUTE = "data-mermaid-token-pin"

/**
 * 画面の図の中のトークンを、描いたときに解いた hex に固定する。
 * 透けるトークン（`--surface-raised`・`--ink-quiet` など）は地に重ねた hex で描いているので、var のまま解くと重なる所（矢じりの根元・線の交点）の色が変わる。
 * `pre` ではなく中の SVG に置くのは、`resolveFigureTheme` が `pre` で読むトークンを固定しないため（固定すると色の変更を見落とす）。
 * 切り離した書き出しの写しには `body` が無く当たらないので、書き出しには入らない。
 */
function pinScreenTokens(): void {
  const declarations = [...pinnedHexOfToken()].map(([token, hex]) => `${token}: ${hex};`).join(" ")
  screenPinStyle().textContent =
    declarations === "" ? "" : `@media screen { body pre.mermaid-figure svg { ${declarations} } }`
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
