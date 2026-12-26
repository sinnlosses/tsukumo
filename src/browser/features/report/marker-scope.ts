// 図の矢じりの定義の `id` に付ける頭。
// 同じ図を持つ紙が文書に2枚並ぶと `url(#…)` は先の定義を指し、そちらが `display: none` だと矢じりが消える。

import { createContext } from "react"

export const MarkerScopeContext = createContext("")
