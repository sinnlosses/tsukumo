import { ChevronDown } from "lucide-react"
import { useRef, useState, type ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { Popover } from "../../../ui/popover/popover.tsx"
import { Text } from "../../../ui/text/text.tsx"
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
      <Button
        variant="outline"
        size="label"
        pressed="none"
        disabled={false}
        // 中身が要素だと Astryx の `aria-label` は見える字だけになり、`title` の印の文が名前から落ちる。
        ariaLabel={[
          showGroup && group !== undefined ? `${group.label} ›` : "",
          selected.label,
          markSentence(own),
          hasOthers ? "ほか" : "",
        ]
          .filter((part) => part !== "")
          .join(" ")}
        disclosure={{ kind: "popover", popup: "menu", ref: chipRef, expanded: open }}
        className={styles["chip"] ?? ""}
        onClick={() => {
          setListWidth(Math.max(LIST_MIN_WIDTH, chipRef.current?.offsetWidth ?? 0))
          setOpen(!open)
        }}
      >
        <Text
          element="span"
          size="label"
          tone="inherit"
          weight="inherit"
          className={styles["chip-body"] ?? ""}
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
        </Text>
      </Button>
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
