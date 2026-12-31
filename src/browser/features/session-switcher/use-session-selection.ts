// 札の詳細で選んでいる1件と、その1件の中身の取得。

import { useState } from "react"

import type { SessionId } from "../../../shared/session/session-id.ts"
import { isSelectable, neighborSessionRow, selectedSessionRow } from "./session-row-selection.ts"
import type { SessionSwitcherRow } from "./session-switcher-row.ts"
import { useSessionDigest, type SessionDigestView } from "./use-session-digest.ts"

type SessionSelection = {
  /** 選んでいる行。選べる行が無ければ無い。 */
  readonly selected?: SessionSwitcherRow
  readonly digest: SessionDigestView
  /** 使用中の行は無視する。 */
  readonly select: (sessionId: SessionId) => void
  /** 使用中の行を飛ばして、選びを前後へ動かす。 */
  readonly move: (step: number) => void
}

export function useSessionSelection(
  rows: readonly SessionSwitcherRow[],
  initialId?: SessionId,
): SessionSelection {
  const [selectedId, setSelectedId] = useState(initialId)
  const selected = selectedSessionRow(rows, selectedId)
  const digest = useSessionDigest(
    selected === undefined ? { kind: "none" } : { kind: "session", sessionId: selected.sessionId },
  )

  return {
    selected,
    digest,
    select: (sessionId) => {
      if (rows.some((row) => row.sessionId === sessionId && isSelectable(row))) {
        setSelectedId(sessionId)
      }
    },
    move: (step) => {
      const next =
        selected === undefined ? undefined : neighborSessionRow(rows, selected.sessionId, step)
      if (next !== undefined) {
        setSelectedId(next.sessionId)
      }
    },
  }
}
