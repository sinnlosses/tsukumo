// 状態の 3 値を ✓・△・✕ の記号で描く。読み上げは表の状態のセルと同じ語。

import type { ReactElement } from "react"

import { CELL_STATUS_MARKS } from "../../../../shared/report/table-layout.ts"
import { Text, type TextTone } from "../../../components/ui/text/text.tsx"

type CellStatus = keyof typeof CELL_STATUS_MARKS

const STATUS_SYMBOLS = {
  ok: { symbol: "✓", tone: "state-ok" },
  warn: { symbol: "△", tone: "state-warn" },
  ng: { symbol: "✕", tone: "state-ng" },
} as const satisfies Record<CellStatus, { symbol: string; tone: TextTone }>

export function StatusSymbol(props: { readonly status: CellStatus }): ReactElement {
  const { symbol, tone } = STATUS_SYMBOLS[props.status]
  return (
    <span role="img" aria-label={CELL_STATUS_MARKS[props.status].label}>
      <Text element="span" size="inherit" tone={tone} weight="bold" className="">
        {symbol}
      </Text>
    </span>
  )
}
