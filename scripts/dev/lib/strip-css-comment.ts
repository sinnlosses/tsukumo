// 組み立てた CSS からブロックコメントを落とす。
// 文字列や `url()` の中の `/*` を壊さないよう、正規表現でなく postcss で読んで `comment` ノードを消す。

import postcss from "postcss"

export function stripCssComment(css: string): string {
  const root = postcss.parse(css)
  root.walkComments((comment) => {
    comment.remove()
  })
  return root.toString()
}
