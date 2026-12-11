// キャラクター画面の左の列、パックの一覧。
// 見出し「キャラクター」と件数、パックごとの行（丸い顔・名前・「表情 <枚数> · 使用中」・定義が読めなければその字）、点線の「新しく作る」を置く。
//
// 行はただのリンク（`#character?pack=<名前>`）で、押すと右側がそのパックの詳しい設定に替わる。
// 選んでいる行は `aria-current="page"` で示す（色だけにしない）。

import type { ReactElement } from "react"

import { EXPRESSIONS } from "../../../../../../shared/character-pack/expression.ts"
import { usePackHref } from "../../../../../stores/screen.tsx"
import { useSession } from "../../../../../stores/session.ts"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { PlusIcon } from "../../../../ui/icon/icon.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { UNREADABLE_DEFINITION_LABEL } from "../../domain/character-edit-copy.ts"
import { useSelectedPack } from "../hooks/use-selected-pack.ts"
import styles from "./character-list.module.css"

export function CharacterList(props: { readonly onCreate: () => void }): ReactElement {
  const packs = useSession((session) => session.state.characterPacks)
  const selected = useSelectedPack()
  const packHref = usePackHref()
  const selectedName = selected.kind === "ready" ? selected.character.pack : undefined

  return (
    <nav className={styles["character-list"]} aria-label="キャラクター一覧">
      <div className={styles["character-list-heading"]}>
        <Heading level={2} tone="inherit" weight="bold" className="">
          キャラクター
        </Heading>
        <Text element="span" size="action" tone="ink-quiet" weight="inherit" className="">
          {packs.length}
        </Text>
      </div>
      {packs.map((entry) => {
        const count = entry.character.expressionsWithPortrait.length
        const countText =
          count === EXPRESSIONS.length
            ? `表情 ${String(count)}`
            : `表情 ${String(count)} / ${String(EXPRESSIONS.length)}`
        const isSelected = entry.name === selectedName
        return (
          <a
            key={entry.name}
            className={styles["character-list-row"]}
            href={packHref(entry.name)}
            aria-current={isSelected ? "page" : undefined}
          >
            <CharacterFace
              url={entry.character.face}
              alt=""
              className={styles["character-list-face"]}
              blank={<span className={styles["character-list-face-blank"]} />}
            />
            <VStack
              element="span"
              name={{ kind: "none" }}
              gap="none"
              align="stretch"
              justify="start"
              wrap="nowrap"
              className={styles["character-list-text"]}
            >
              <Text
                element="span"
                size="subheading"
                tone="inherit"
                weight={isSelected ? "bold" : "normal"}
                className={styles["character-list-name"]}
              >
                {entry.label}
              </Text>
              <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
                {entry.inUse ? `${countText} · 使用中` : countText}
              </Text>
              {entry.unreadableDefinition !== undefined && (
                <Text element="span" size="label" tone="state-warn" weight="inherit" className="">
                  {UNREADABLE_DEFINITION_LABEL[entry.unreadableDefinition.problem]}
                </Text>
              )}
            </VStack>
          </a>
        )
      })}
      <Button
        variant="secondary"
        size="subheading"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        className={styles["character-list-new"]}
        onClick={props.onCreate}
      >
        <PlusIcon />
        新しく作る
      </Button>
    </nav>
  )
}
