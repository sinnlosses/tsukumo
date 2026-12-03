// 狭い画面のいまの行の入口。

import type { ReactElement } from "react"

import { useNowLine } from "./hooks/use-now-line.ts"
import { PresentationalNowLine } from "./presentational-now-line.tsx"

export function NowLine(): ReactElement | undefined {
  return <PresentationalNowLine line={useNowLine()} />
}
