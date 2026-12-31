// 札のセッション側の行を押すと、札の右隣に開く詳細。
// 中身は切り替え画面の右の欄と同じ部品（`SessionSwitcherDetail`）で、ここではピンの切り替えを足し、足元にキーの印を添える。

import type { ReactElement } from "react"

import { SessionSwitcherDetail } from "../../../../../features/session-switcher/session-switcher-detail.tsx"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { PinIcon } from "../../../../ui/icon/icon.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
import { Popover } from "../../../../ui/popover/popover.tsx"
import { SESSION_DETAIL_ATTRIBUTE, type SessionDetailPop } from "./hooks/use-session-detail-pop.ts"
import type { SessionDetailModel } from "./hooks/use-session-outline.ts"
import styles from "./report-outline.module.css"

const PIN_LABEL = "ピン留めする"
const UNPIN_LABEL = "ピンを外す"

type SessionDetailPanelProps = {
  readonly detail?: SessionDetailModel
  readonly pop: SessionDetailPop
}

export function SessionDetailPanel({ detail, pop }: SessionDetailPanelProps): ReactElement {
  return (
    <Popover
      open={detail !== undefined}
      anchorRef={pop.anchorRef}
      ariaLabel={
        detail === undefined ? "セッションの詳細" : `セッション ${detail.row.shortId} の詳細`
      }
      width={pop.place.width}
      placement={{ kind: "at", left: pop.place.left, top: pop.place.top }}
      onClose={() => {
        if (detail !== undefined && pop.shouldClose()) {
          detail.onClose()
        }
      }}
      className=""
    >
      {detail !== undefined && (
        <div
          {...{ [SESSION_DETAIL_ATTRIBUTE]: "" }}
          className={styles["session-detail-panel"]}
          style={{ maxBlockSize: `${String(pop.place.maxHeight)}px` }}
        >
          <div className={styles["session-detail-scroll"]}>
            <SessionSwitcherDetail
              row={detail.row}
              digest={detail.digest}
              face={
                <CharacterFace
                  url={detail.faceUrl}
                  alt={detail.characterName}
                  className={styles["session-detail-face"]}
                />
              }
              actions={detail.actions}
              titleAction={<SessionPinToggle detail={detail} />}
              blocked={detail.blocked}
              blockedTitle={detail.blockedTitle}
              onSwitch={detail.onSwitch}
            />
          </div>
          <div className={styles["session-detail-hints"]}>
            <span>
              <Kbd keys="↑" /> <Kbd keys="↓" /> 選ぶ
            </span>
            <span>
              <Kbd keys="Esc" /> 閉じる
            </span>
          </div>
        </div>
      )}
    </Popover>
  )
}

function SessionPinToggle({ detail }: { readonly detail: SessionDetailModel }): ReactElement {
  const { row, actions } = detail
  const pinned = row.pin !== undefined
  const refusal = actions.pinRefusalTitle(row.sessionId)
  return (
    <Button
      variant="secondary"
      size="action"
      pressed="none"
      disabled={refusal !== undefined}
      disclosure={{ kind: "none" }}
      title={refusal}
      className={styles["session-detail-pin"]}
      onClick={() => {
        actions.setPinned(row.sessionId, !pinned)
      }}
    >
      <PinIcon />
      {pinned ? UNPIN_LABEL : PIN_LABEL}
    </Button>
  )
}
