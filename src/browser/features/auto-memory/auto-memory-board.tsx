// 記憶の一覧モード（左に表・右に本文のモーダル）の入口。
// 本文の描き手はタスクの本文と同じもので、機能どうしは import しないので置く側から受ける。

import type { ReactElement } from "react"

import type { AutoMemoryBoardRequest } from "../../stores/auto-memory-board-request.ts"
import type { AutoMemoryBodyRenderer } from "./components/auto-memory-article.tsx"
import { useAutoMemoryBoard } from "./hooks/use-auto-memory-board.ts"
import { PresentationalAutoMemoryBoard } from "./presentational-auto-memory-board.tsx"

export function AutoMemoryBoard(props: {
  readonly request: AutoMemoryBoardRequest
  readonly onClose: () => void
  readonly Body: AutoMemoryBodyRenderer
}): ReactElement {
  return (
    <PresentationalAutoMemoryBoard
      {...useAutoMemoryBoard(props.request, props.onClose)}
      Body={props.Body}
    />
  )
}
