// このタブで描いたグラフの中身の記録。草稿で描いたグラフを確定版がもう一度伸ばさないために使う。
// 中身は会話の内容なので、タブのメモリの外（保存先・ログ）へは出さない。

/** 覚えておく件数。越えたら古いものから忘れ、忘れた中身は次に付いたときにまた動く。 */
const DRAWN_CHART_LIMIT = 100

const drawnSpecs = new Set<string>()

export function hasDrawnChart(spec: string): boolean {
  return drawnSpecs.has(spec)
}

export function rememberDrawnChart(spec: string): void {
  drawnSpecs.delete(spec)
  drawnSpecs.add(spec)
  const [oldest] = drawnSpecs
  if (drawnSpecs.size > DRAWN_CHART_LIMIT && oldest !== undefined) {
    drawnSpecs.delete(oldest)
  }
}
