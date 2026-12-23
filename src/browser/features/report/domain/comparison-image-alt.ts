// 見比べの部品の画像の代替テキストを決める。

/** 見比べの画像の代替テキスト。`imageLabel` は「前の画面」「後の画面」か「（側の見出し）の画面」で、題があれば続ける。 */
export function comparisonImageAltOf(imageLabel: string, title: string): string {
  return title.trim() === "" ? imageLabel : `${imageLabel}: ${title}`
}
