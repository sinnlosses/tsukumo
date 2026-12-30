// サイドバーの一覧を操作しているあいだ、行のセリフを差し替えずに保つ。セリフの長さで行の高さが変わり、押す行がずれるのを防ぐ。

import { type FocusEvent, type RefObject, useRef, useState } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { useBeforePaintSync } from "../../../../hooks/use-before-paint-sync.ts"
import type { SidebarGroup } from "../domain/sidebar-group.ts"

type ListOccupancy = {
  /** 一覧の中にポインタかフォーカスがあるか。 */
  readonly occupied: boolean
  readonly listRef: RefObject<HTMLDivElement | null>
  readonly onPointerEnter: () => void
  readonly onPointerLeave: () => void
  readonly onFocus: () => void
  readonly onBlur: (event: FocusEvent) => void
}

export function useListOccupancy(groups: readonly SidebarGroup[]): ListOccupancy {
  const listRef = useRef<HTMLDivElement>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const [focusInside, setFocusInside] = useState(false)
  const holds = (target: EventTarget | null): boolean =>
    target instanceof Node && (listRef.current?.contains(target) ?? false)
  // フォーカスのあった行が消えると blur が来ない。
  useBeforePaintSync(() => {
    if (groups.length === 0 || !holds(document.activeElement)) {
      setFocusInside(false)
    }
  }, [groups])
  return {
    occupied: pointerInside || focusInside,
    listRef,
    onPointerEnter: () => {
      setPointerInside(true)
    },
    onPointerLeave: () => {
      setPointerInside(false)
      setFocusInside(holds(document.activeElement))
    },
    onFocus: () => {
      setFocusInside(true)
    },
    // blur のあいだの `document.activeElement` は body なので、移る先で決める。
    onBlur: ({ relatedTarget }) => {
      setFocusInside(holds(relatedTarget))
    },
  }
}

type HeldSpeech = {
  readonly status: SessionOverview["status"]
  readonly speech?: string
}

/** `held` のあいだは前のセリフを返す。答え待ちか失敗へ変わったときだけは、その時点の最新へ替える。 */
export function useHeldSpeech(latest: HeldSpeech, held: boolean): string | undefined {
  const [shown, setShown] = useState(latest)
  const called =
    latest.status !== shown.status &&
    (latest.status === "awaiting-answer" || latest.status === "failed")
  const speech = held && !called ? shown.speech : latest.speech
  if (shown.status !== latest.status || shown.speech !== speech) {
    setShown({ status: latest.status, speech })
  }
  return speech
}
