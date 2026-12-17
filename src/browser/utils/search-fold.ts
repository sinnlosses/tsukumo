// 探す欄の語と欄の畳み方。

/** NFKC・小文字にし、ハイフン・ダッシュ・マイナス・長音記号を - に寄せる（範囲の 〜 ～ は寄せない）。 */
export function foldForSearch(text: string): string {
  return text.normalize("NFKC").toLowerCase().replaceAll(DASH_LIKE, "-")
}

const DASH_LIKE = /[‐-―−ー]/gu
