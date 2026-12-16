// 方向の制御文字（UAX #9 の明示の書式の文字9つ）を、見える印に替える道具。
// 見えないまま描くと、字の並びが論理の順と食い違って読める（Trojan Source）。

// 整形が制御文字の実体へ戻さないよう、正規表現の文字列の中でエスケープする。
const BIDI_CONTROL = new RegExp("[\\u202A-\\u202E\\u2066-\\u2069]", "g")

/** `U+202E` を `⟦U+202E⟧` のように、コードポイントの番号を括弧で囲んだ印にする。ほかの字と順は変えない。 */
export function markBidiControls(text: string): string {
  return text.replace(BIDI_CONTROL, (char) => {
    const hex = (char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")
    return `⟦U+${hex}⟧`
  })
}

/** 方向の制御文字の個数。 */
export function countBidiControls(text: string): number {
  return text.match(BIDI_CONTROL)?.length ?? 0
}
