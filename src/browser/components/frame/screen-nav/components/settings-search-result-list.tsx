import type { ReactElement } from "react"

import {
  SETTING_ENTRIES,
  SETTING_FACE_LABEL,
  SETTING_GROUP_HEADING,
  type SettingEntry,
} from "../../../../domain/setting-entry.ts"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import { Text } from "../../../ui/text/text.tsx"
import styles from "./screen-nav-settings-dialog.module.css"

/** 名前・説明・群の名前のどれかに語を含む項目を、宣言の並びのまま出す。当てる元は `SETTING_ENTRIES` だけ。 */
export function SettingsSearchResultList(props: {
  readonly word: string
  readonly onPick: (target: { readonly faceKey: string; readonly itemKey: string }) => void
}): ReactElement {
  const { word, onPick } = props
  const needle = word.toLowerCase()
  const includesWord = (text: string): boolean => text.toLowerCase().includes(needle)
  const entries: readonly SettingEntry[] = SETTING_ENTRIES
  const hits = entries.filter(
    (entry) =>
      includesWord(entry.label) ||
      includesWord(entry.description) ||
      (entry.group !== undefined && includesWord(SETTING_GROUP_HEADING[entry.group].label)),
  )
  return (
    <div className={styles["results"]}>
      <Text
        element="h2"
        size="subheading"
        tone="ink"
        weight="bold"
        className={styles["results-head"]}
      >
        {`「${word}」で探した結果`}
      </Text>
      {hits.length === 0 ? (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["results-empty"]}
        >
          当たる設定が無い
        </Text>
      ) : (
        <ul className={styles["result-list"]}>
          {hits.map((entry) => (
            <li key={entry.itemKey}>
              <RowButton
                hover="self"
                className={styles["result"]}
                onClick={() => {
                  onPick({ faceKey: entry.faceKey, itemKey: entry.itemKey })
                }}
              >
                <span className={styles["result-name"]}>
                  <Highlighted text={entry.label} word={word} />
                </span>
                <span className={styles["result-note"]}>
                  {SETTING_FACE_LABEL[entry.faceKey]}
                  {entry.group !== undefined && (
                    <>
                      {" › "}
                      <Highlighted text={SETTING_GROUP_HEADING[entry.group].label} word={word} />
                    </>
                  )}
                  {" — "}
                  <Highlighted text={entry.description} word={word} />
                </span>
              </RowButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 当たった字を差し色にして返す。大文字小文字は区別しない。 */
function Highlighted(props: { readonly text: string; readonly word: string }): ReactElement {
  const { text, word } = props
  const at = text.toLowerCase().indexOf(word.toLowerCase())
  if (at < 0) {
    return <>{text}</>
  }
  const end = at + word.length
  return (
    <>
      {text.slice(0, at)}
      <mark className={styles["hit"]}>{text.slice(at, end)}</mark>
      {text.slice(end)}
    </>
  )
}
