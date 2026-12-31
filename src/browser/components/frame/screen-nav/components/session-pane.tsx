// 切り替え画面の右の欄のうち、セッションの行を選んだときの中身（1件のまとめと、やり取りの並び）。
// 描いたときに取りに行くので、選んでいないセッションの分は要求しない。

import type { ReactElement } from "react"

import type { SessionTurnSummary } from "../../../../../shared/session/session-turn-list.ts"
import type { CharacterFaceInfo } from "../../../../domain/character-face.ts"
import { SessionSwitcherDetail } from "../../../../features/session-switcher/session-switcher-detail.tsx"
import type { SessionSwitcherRow } from "../../../../features/session-switcher/session-switcher-row.ts"
import { useSessionDigest } from "../../../../features/session-switcher/use-session-digest.ts"
import type { SessionRowActions } from "../../../../features/session-switcher/use-session-row-action.ts"
import {
  useSessionTurnList,
  type SessionTurnListView,
} from "../../../../features/session-switcher/use-session-turn-list.ts"
import { CheckIcon } from "../../../ui/icon/icon.tsx"
import { CharacterFace } from "../../character-face.tsx"
import type { ScreenNavSessionSwitcher } from "../hooks/use-session-switcher.ts"
import { PaneNote, PanePart } from "./session-pane-part.tsx"
import styles from "./session-pane.module.css"

const TURNS_LABEL = "やり取り"
const LOADING = "読み込み中…"
const UNAVAILABLE = "やり取りは読めなかった"
const NO_TURNS = "やり取りはまだ無い"
const NO_REQUEST_TEXT = "（文面なし）"

type SessionPaneProps = {
  readonly row: SessionSwitcherRow
  readonly switcher: ScreenNavSessionSwitcher
  readonly character: CharacterFaceInfo
  readonly actions: SessionRowActions
}

export function SessionPane({ row, switcher, character, actions }: SessionPaneProps): ReactElement {
  const digest = useSessionDigest({ kind: "session", sessionId: row.sessionId })
  const turns = useSessionTurnList(row.sessionId)
  return (
    <>
      <SessionSwitcherDetail
        row={row}
        digest={digest}
        face={
          <CharacterFace
            url={character.url}
            alt={character.alt}
            className={styles["session-pane-face"]}
          />
        }
        actions={actions}
        blocked={switcher.blocked}
        blockedTitle={switcher.blockedTitle}
        onSwitch={switcher.onSwitch}
      />
      <PanePart label={TURNS_LABEL}>
        <TurnList view={turns} />
      </PanePart>
    </>
  )
}

function TurnList({ view }: { readonly view: SessionTurnListView }): ReactElement {
  if (view.kind !== "known") {
    return <PaneNote>{view.kind === "loading" ? LOADING : UNAVAILABLE}</PaneNote>
  }
  return (
    <>
      {view.omittedCount > 0 && (
        <PaneNote>{`これより前の ${String(view.omittedCount)} 件は表示していない`}</PaneNote>
      )}
      {view.turns.length === 0 && <PaneNote>{NO_TURNS}</PaneNote>}
      <ol className={styles["session-pane-steps"]}>
        {view.turns.map((turn, index) => (
          <TurnStep key={`${String(index)}-${turn.request}`} turn={turn} />
        ))}
      </ol>
    </>
  )
}

function TurnStep({ turn }: { readonly turn: SessionTurnSummary }): ReactElement {
  return (
    <li className={styles["session-pane-step"]}>
      <span className={styles["session-pane-step-mark"]} aria-hidden="true">
        <CheckIcon />
      </span>
      <span>{turn.request === "" ? NO_REQUEST_TEXT : turn.request}</span>
      {turn.conclusion !== undefined && (
        <span className={styles["session-pane-step-note"]}>{turn.conclusion}</span>
      )}
    </li>
  )
}
