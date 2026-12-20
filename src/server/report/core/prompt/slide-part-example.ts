// 本文の組み方が `slides` の部品カードで、`Section` を含む例の `Section` の要素と置き換える `Slide`（と `Grid`）。値はすべて架空。

type SlideReplacement = ReadonlyMap<string, readonly unknown[]>

/** `PART_EXAMPLES` の例の `Section` を `Slide` に置き換えた例。置き換える要素が無い部品は例をそのまま返す。 */
export function slidePartExample(component: string, parts: readonly unknown[]): readonly unknown[] {
  return withSectionReplaced(parts, PART_EXAMPLE_SLIDES.get(component))
}

/** 式を結ぶ例の `Section` を `Slide` に置き換えた例。 */
export function slideExpressionExample(
  component: string,
  parts: readonly unknown[],
): readonly unknown[] {
  return withSectionReplaced(parts, EXPRESSION_EXAMPLE_SLIDES.get(component))
}

/** `PART_EXAMPLES` の例の `Section` と置き換える要素。 */
const PART_EXAMPLE_SLIDES: SlideReplacement = new Map([
  [
    "ParameterSlider",
    [slide("架空の上限を振ると、読み込む件数の文が変わる", { visual: "w1", text: "p1" })],
  ],
  [
    "ParameterCheckBox",
    [slide("架空の厳しい検査を含めるかで、検査の範囲の文が変わる", { visual: "w1", text: "p1" })],
  ],
])

/** 式を結ぶ例の `Section` と置き換える要素。 */
const EXPRESSION_EXAMPLE_SLIDES: SlideReplacement = new Map([
  ["ParameterSlider", [slide("所要は worker 数で変わる", { visual: "w1", text: "p1" })]],
  ["ParameterCheckBox", [slide("E2E を含めると直列の所要が延びる", { visual: "c1", text: "p1" })]],
  ["Paragraph", [slide("所要は worker 数で変わる", { visual: "w1", text: "p1" })]],
  ["Stats", [slide("worker 数を増やすと所要が縮む", { visual: "g1" }), grid(["w1", "st1"])]],
  [
    "Chart",
    [
      slide("所要は worker 数を増やすほど縮み、途中から延びる", { visual: "g1" }),
      grid(["w1", "ch1"]),
    ],
  ],
  [
    "ChartGrid",
    [
      slide("フェーズごとの所要は worker 数で変わり方が違う", { visual: "g1" }),
      grid(["w1", "cg1"]),
    ],
  ],
])

function slide(heading: string, fields: { readonly visual: string; readonly text?: string }) {
  return { id: "s1", component: "Slide", heading, ...fields }
}

function grid(children: readonly string[]) {
  return { id: "g1", component: "Grid", children }
}

function withSectionReplaced(
  parts: readonly unknown[],
  replacement?: readonly unknown[],
): readonly unknown[] {
  return replacement === undefined
    ? parts
    : parts.flatMap((part) => (isSection(part) ? replacement : [part]))
}

function isSection(part: unknown): boolean {
  return typeof part === "object" && part !== null && Reflect.get(part, "component") === "Section"
}
