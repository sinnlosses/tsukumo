// やり取りの列の入口。
// 左の列の上へ差し込む。hello 待ちのあいだは出さない。
// 本文の札が出ているあいだはやり取りの並びを出し、やり取りが1件も無いあいだと、始め方の一覧を出しているあいだは、畳めない短い形を出す。
// 題を押した一覧は `<nav>` の外に描く。中に描くと、一覧の ↑↓ が `<nav>` のキー操作に届く。

import type { ReactElement } from "react"

import { useMainViewTurns } from "../../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../../stores/session.ts"
import { useMainViewContent } from "../../stores/main-view-content.ts"
import { useReadingTurn } from "../../stores/reading-turn.ts"
import { travelToTurn } from "../../stores/turn-travel.ts"
import { useHiddenTurnCount, useReportOutlineTurns } from "../hooks/use-report-outline-turn-list.ts"
import { useReportOutline } from "./hooks/use-report-outline.ts"
import { useSessionMenu } from "./hooks/use-session-menu.ts"
import { OutlineBand, PresentationalReportOutline } from "./presentational-report-outline.tsx"
import { SessionMenu } from "./session-menu.tsx"

export function ReportOutline(): ReactElement {
  const turns = useMainViewTurns()
  const welcome = useMainViewContent((state) => state.content.kind === "welcome")
  const awaitingHello = useSession((session) => session.generation === 0)
  const reading = useReadingTurn()
  const shown = !awaitingHello && !welcome && turns.length >= 1
  const banded = !awaitingHello && !shown
  return (
    <>
      {banded && <BandedReportOutline empty={turns.length === 0} />}
      {shown && reading.turnId !== undefined && (
        <ShownReportOutline readingTurnId={reading.turnId} folded={reading.folded} />
      )}
    </>
  )
}

function BandedReportOutline(props: { readonly empty: boolean }): ReactElement {
  const { onToggle, ...menu } = useSessionMenu()
  return (
    <>
      <OutlineBand
        titleButton={{
          title: menu.title,
          buttonRef: menu.titleRef,
          expanded: menu.open,
          onPress: onToggle,
        }}
        empty={props.empty}
      />
      <SessionMenu {...menu} />
    </>
  )
}

function ShownReportOutline(props: {
  readonly readingTurnId: number
  readonly folded: boolean
}): ReactElement {
  const outline = useReportOutline({
    turns: useReportOutlineTurns(),
    readingTurnId: props.readingTurnId,
    folded: props.folded,
    onSelectTurn: (turnId) => {
      travelToTurn(turnId, { folded: "open", focus: "stay" })
    },
  })
  const { onToggle, ...menu } = useSessionMenu()
  const hiddenTurnCount = useHiddenTurnCount()
  return (
    <>
      <PresentationalReportOutline
        {...outline}
        titleButton={{
          title: menu.title,
          buttonRef: menu.titleRef,
          expanded: menu.open,
          onPress: onToggle,
        }}
        hiddenTurnCount={hiddenTurnCount}
      />
      <SessionMenu {...menu} />
    </>
  )
}
