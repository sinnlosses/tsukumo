const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" })

/** 見た目の1字（ZWJ 列・国旗・結合文字を含む書記素）ごとに分ける。 */
export function splitGraphemes(text: string): string[] {
  return Array.from(GRAPHEME_SEGMENTER.segment(text), (part) => part.segment)
}

export function countGraphemes(text: string): number {
  let count = 0
  for (const _ of GRAPHEME_SEGMENTER.segment(text)) {
    count += 1
  }
  return count
}
