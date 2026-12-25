// 帯の左端のキャラクターの顔と、押すと開くキャラクターの選択メニュー。

import clsx from "clsx"
import { useId, type ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import { Surface } from "../../../ui/surface/surface.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { CharacterFace } from "../../character-face.tsx"
import type { ScreenNavCharacterPicker as Picker } from "../hooks/use-character-picker.ts"
import type { ScreenNavSessionTag as ScreenNavSessionTagValue } from "../hooks/use-session-switcher.ts"
import shellStyles from "../screen-nav.module.css"
import styles from "./screen-nav-character-picker.module.css"
import { ScreenNavSessionTag } from "./screen-nav-session-tag.tsx"

type ScreenNavCharacterPickerProps = {
  readonly picker: Picker
  /** 帯から札を落とすほど狭い画面で、メニューの頭に1行で出す部屋の名前と短縮ID。 */
  readonly sessionTag: ScreenNavSessionTagValue
}

const IN_USE_MARK = "使用中"

export function ScreenNavCharacterPicker(props: ScreenNavCharacterPickerProps): ReactElement {
  const { picker, sessionTag } = props
  // 預け先はここで分解して受ける（`picker.toggleRef` の形のまま渡すと `react(refs)` が落ちる）。
  const { toggleRef, rootRef } = picker
  const panelId = useId()

  return (
    <div className={styles["screen-nav-character-picker"]} ref={rootRef}>
      <Button
        variant="ghost"
        size="body"
        pressed="none"
        disabled={false}
        ariaLabel={picker.label}
        disclosure={{
          kind: "popover",
          popup: "none",
          ref: toggleRef,
          expanded: picker.open,
          controls: panelId,
        }}
        title={picker.label}
        className={styles["screen-nav-character-picker-toggle"]}
        onClick={picker.onToggle}
      >
        {/* `shellStyles` の class は見た目を持たず、`screen-nav.module.css` の `@media` の選択子を当てるためだけに重ねる。 */}
        <CharacterFace
          url={picker.face.url}
          alt={picker.face.alt}
          className={clsx(styles["screen-nav-face"], shellStyles["screen-nav-face"])}
        />
      </Button>
      {picker.open && (
        <Surface
          tone="surface"
          space="none"
          radius="md"
          shadow="none"
          className={styles["screen-nav-character-picker-panel"]}
        >
          <div className={styles["screen-nav-character-picker-head"]}>
            <ScreenNavSessionTag
              tag={{
                ...sessionTag,
                onOpen: () => {
                  picker.close()
                  sessionTag.onOpen()
                },
              }}
              placement="character-picker"
            />
          </div>
          <ul
            id={panelId}
            className={styles["screen-nav-character-picker-list"]}
            aria-label="キャラクター"
          >
            {picker.options.map((option) => (
              <li key={option.name}>
                <RowButton
                  hover="self"
                  className={styles["screen-nav-character-picker-option"]}
                  current={option.inUse}
                  disabled={picker.blocked && !option.inUse}
                  title={option.inUse ? undefined : picker.blockedTitle}
                  onClick={() => picker.onPick(option.name)}
                >
                  <CharacterFace
                    url={option.face.url}
                    alt=""
                    className={styles["screen-nav-character-picker-face"]}
                    blank={<span className={styles["screen-nav-character-picker-face-blank"]} />}
                  />
                  <Text
                    element="span"
                    size="inherit"
                    tone="inherit"
                    weight="inherit"
                    className={styles["screen-nav-character-picker-name"]}
                  >
                    {option.label}
                  </Text>
                  {option.inUse && (
                    <Text
                      element="span"
                      size="label"
                      tone="accent"
                      weight="inherit"
                      className={styles["screen-nav-character-picker-in-use"]}
                    >
                      {IN_USE_MARK}
                    </Text>
                  )}
                </RowButton>
              </li>
            ))}
          </ul>
        </Surface>
      )}
    </div>
  )
}
