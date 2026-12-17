import { ChevronDown } from "lucide-react"
import { useRef, useState, type ReactElement } from "react"

import { Popover } from "../../../ui/popover/popover.tsx"
import { othersMarkOf, type NavMark } from "../domain/settings-nav-mark.ts"
import dialogStyles from "./screen-nav-settings-dialog.module.css"
import { FACE_GROUPS, type Face } from "./screen-nav-settings-face.tsx"
import { SettingsFaceList } from "./settings-face-list.tsx"
import styles from "./settings-nav-chip.module.css"
import { NavMarkBadges } from "./settings-nav-mark-badge.tsx"

/** 一覧の幅の下限。札が狭くても、ページ名と印が収まる幅で開く。 */
const LIST_MIN_WIDTH = 320

/**
 * 狭い幅で、選んだページを見せる札。押すと札に結んだ一覧が開き、ページを選ぶと閉じてから移る。
 * `showGroup` を落とすと群の名前を省く（背の低い窓）。
 */
export function SettingsNavChip(props: {
  readonly selected: Face
  readonly marks: ReadonlyMap<string, NavMark>
  readonly repositoryName: string
  readonly showGroup: boolean
  readonly onPickFace: (key: string) => void
  readonly onReplayFirstNotes: () => void
}): ReactElement {
  const { selected, marks, repositoryName, showGroup, onPickFace, onReplayFirstNotes } = props
  const chipRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [listWidth, setListWidth] = useState(LIST_MIN_WIDTH)
  const Icon = selected.icon
  const group = FACE_GROUPS.find((faceGroup) => faceGroup.group === selected.group)
  const own = marks.get(selected.key) ?? { unsaved: false, changedCount: 0 }
  const others = othersMarkOf(marks, selected.key)
  const hasOthers = others.unsaved || others.changedCount > 0

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className={styles["chip"]}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={(event) => {
          setListWidth(Math.max(LIST_MIN_WIDTH, event.currentTarget.offsetWidth))
          setOpen(!open)
        }}
      >
        <Icon size={16} strokeWidth={1.8} />
        {showGroup && group !== undefined && (
          <span className={styles["chip-group"]}>{`${group.label} ›`}</span>
        )}
        <span className={styles["chip-name"]}>{selected.label}</span>
        <span className={dialogStyles["mark-inline"]} title={markSentence(own)}>
          <NavMarkBadges mark={own} />
        </span>
        {hasOthers && (
          <span className={styles["chip-others"]} title={`ほかのページ: ${markSentence(others)}`}>
            ほか
            <span className={dialogStyles["mark-inline"]}>
              <NavMarkBadges mark={others} />
            </span>
          </span>
        )}
        <span className={styles["chip-spacer"]} />
        <ChevronDown size={16} strokeWidth={1.8} className={styles["chip-caret"]} />
      </button>
      <Popover
        open={open}
        anchorRef={chipRef}
        ariaLabel="設定のページの一覧"
        width={listWidth}
        placement={{ kind: "below", alignment: "start" }}
        onClose={() => {
          setOpen(false)
        }}
        className={styles["list"]}
      >
        <nav className={styles["list-nav"]} aria-label="設定の項目">
          <SettingsFaceList
            selectedKey={selected.key}
            marks={marks}
            repositoryName={repositoryName}
            onPickFace={(key) => {
              setOpen(false)
              onPickFace(key)
            }}
            onReplayFirstNotes={() => {
              setOpen(false)
              onReplayFirstNotes()
            }}
          />
        </nav>
      </Popover>
    </>
  )
}

/** 印の文。未保存と件数のどちらもあれば並べる。 */
function markSentence(mark: NavMark): string {
  const parts = [
    ...(mark.unsaved ? ["未保存の変更がある"] : []),
    ...(mark.changedCount > 0 ? [`既定と違う項目が ${String(mark.changedCount)} 件ある`] : []),
  ]
  return parts.join("・")
}
