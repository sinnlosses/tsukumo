import clsx from "clsx"
import { Fragment, type ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { Text } from "../../../ui/text/text.tsx"
import type { NavMark } from "../domain/settings-nav-mark.ts"
import styles from "./screen-nav-settings-dialog.module.css"
import { FACES, FACE_GROUPS } from "./screen-nav-settings-face.tsx"
import { NavMarkBadges } from "./settings-nav-mark-badge.tsx"

/** 設定のページの一覧。群の見出し・リポジトリの名前・ページ（印つき）・末尾の「初回の説明をもう一度出す」。 */
export function SettingsFaceList(props: {
  readonly selectedKey: string
  readonly marks: ReadonlyMap<string, NavMark>
  readonly repositoryName: string
  readonly onPickFace: (key: string) => void
  readonly onReplayFirstNotes: () => void
}): ReactElement {
  const { selectedKey, marks, repositoryName, onPickFace, onReplayFirstNotes } = props
  return (
    <>
      {FACE_GROUPS.map((faceGroup) => {
        const aside = faceGroup.group === "repository" ? repositoryName : faceGroup.aside
        return (
          <Fragment key={faceGroup.group}>
            <Text
              element="p"
              size="label"
              tone="ink-quiet"
              weight="inherit"
              className={styles["nav-group"]}
            >
              <span>{faceGroup.label}</span>
              {aside !== "" && <span>{aside}</span>}
            </Text>
            {FACES.filter((face) => face.group === faceGroup.group).map((face) => {
              const Icon = face.icon
              const isSelected = face.key === selectedKey
              const mark = marks.get(face.key) ?? { unsaved: false, changedCount: 0 }
              return (
                <button
                  type="button"
                  key={face.key}
                  title={
                    mark.unsaved
                      ? "未保存の変更がある"
                      : mark.changedCount > 0
                        ? `既定と違う項目が ${String(mark.changedCount)} 件ある`
                        : undefined
                  }
                  className={clsx(styles["nav-item"], isSelected && styles["nav-item-selected"])}
                  aria-current={isSelected ? "page" : undefined}
                  onClick={() => {
                    onPickFace(face.key)
                  }}
                >
                  <Icon size={16} strokeWidth={1.8} />
                  {face.label}
                  <NavMarkBadges mark={mark} />
                </button>
              )
            })}
          </Fragment>
        )
      })}
      <span className={styles["nav-spacer"]} />
      <Button
        variant="ghost"
        size="body"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        className={styles["nav-foot"]}
        onClick={onReplayFirstNotes}
      >
        初回の説明をもう一度出す
      </Button>
    </>
  )
}
