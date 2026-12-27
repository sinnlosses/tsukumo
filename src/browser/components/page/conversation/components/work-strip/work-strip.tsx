// 進み具合のプログレスバーの入口。
// 広い画面は札の頭に置き、「手順」の口は帯の下に重なる面で開く（`popover`）。
// 狭い画面は画面の頭に差し込み、「手順」の口は下から上がる板で開く（`sheet`）。

import { useRef, type ReactElement } from "react"

import { useCurrentWork } from "../../../../../features/current-work/use-current-work.ts"
import { useWorkStripNow } from "./hooks/use-work-strip-now.ts"
import { useWorkStripPhaseDetail } from "./hooks/use-work-strip-phase-detail.ts"
import { useWorkStripSegmentList } from "./hooks/use-work-strip-segment-list.ts"
import { useWorkStripStepsPop } from "./hooks/use-work-strip-steps-pop.ts"
import { useWorkStrip } from "./hooks/use-work-strip.ts"
import { PresentationalWorkStrip } from "./presentational-work-strip.tsx"

export function WorkStrip(props: { readonly stepsOpener: "popover" | "sheet" }): ReactElement {
  return props.stepsOpener === "sheet" ? <SheetWorkStrip /> : <PopoverWorkStrip />
}

function PopoverWorkStrip(): ReactElement {
  return (
    <PresentationalWorkStrip
      strip={useWorkStrip()}
      now={useWorkStripNow()}
      track={useWorkStripSegmentList()}
      phaseDetail={useWorkStripPhaseDetail()}
      stepsOpener={{ kind: "popover", pop: useWorkStripStepsPop() }}
    />
  )
}

function SheetWorkStrip(): ReactElement {
  const boundaryRef = useRef<HTMLElement>(null)
  return (
    <PresentationalWorkStrip
      strip={useWorkStrip()}
      now={useWorkStripNow()}
      track={useWorkStripSegmentList()}
      phaseDetail={useWorkStripPhaseDetail()}
      stepsOpener={{ kind: "sheet", work: useCurrentWork(boundaryRef), boundaryRef }}
    />
  )
}
