// 狭い画面の「手順」の板の口。板を閉じる要求と「お伺いへ」を組み立てる（開閉の値は store が持つ）。

import { type RefObject, useRef } from "react"

import { useInquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import { useTurnSelection } from "../../../../../../stores/turn-selection.ts"
import { useWorkStripSteps } from "../../../stores/work-strip-step-list.ts"

export type WorkStripStepsSheet = {
  /** 「手順」の口。板を閉じるとフォーカスを戻す先。 */
  readonly toggleRef: RefObject<HTMLButtonElement | null>
  readonly onClose: () => void
  /** 板を閉じ、最新のやり取りのお伺いのカードまで連れていく。 */
  readonly onGoToInquiry: () => void
}

export function useWorkStripStepsSheet(): WorkStripStepsSheet {
  const closeSteps = useWorkStripSteps((state) => state.closeSteps)
  const { activeTurnId, newestTurnId, selectTurn } = useTurnSelection()
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)
  const toggleRef = useRef<HTMLButtonElement>(null)

  return {
    toggleRef,
    onClose: () => {
      closeSteps()
      toggleRef.current?.focus()
    },
    onGoToInquiry: () => {
      closeSteps()
      if (newestTurnId !== undefined && activeTurnId !== newestTurnId) {
        selectTurn(newestTurnId)
      }
      requestInquiryJump({ focus: false })
    },
  }
}
