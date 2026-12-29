// 内容部品の `fold` を最初から開いて描くための値。既定では畳みは閉じて始まる。

import { createContext } from "react"

/** 開いて始める畳みを持つ部品の ID。 */
export const OpenedFoldIdContext = createContext<string | undefined>(undefined)

/** いま描いている部品の、いちばん外の畳みを開いて始めるか。 */
export const StartsOpenContext = createContext(false)
