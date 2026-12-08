// 記憶の概要の探す欄。見出しの帯の下に常設する。
// 選んでいる行は `aria-activedescendant` で指し、DOM のフォーカスは欄に残す。
// 件数と「×」の枠は語が無くても確保し、頭の高さを変えない。

import type { ReactElement } from "react"

import { CloseIcon, SearchIcon } from "../../components/ui/icon/icon.tsx"
import { SearchField } from "../../components/ui/search-field/search-field.tsx"
import { Surface } from "../../components/ui/surface/surface.tsx"
import styles from "./auto-memory-search-field.module.css"
import type { AutoMemoryOverviewModel } from "./use-auto-memory-overview-model.ts"

export function AutoMemorySearchField(props: {
  readonly model: AutoMemoryOverviewModel
}): ReactElement {
  const { model } = props
  const searching = model.overview.kind === "search"
  return (
    <Surface
      tone="ground"
      space="none"
      radius="md"
      shadow="none"
      className={styles["auto-memory-search"]}
    >
      <span className={styles["auto-memory-search-icon"]}>
        <SearchIcon />
      </span>
      <SearchField
        label="記憶を探す"
        listId={model.listId}
        activeOptionId={model.activeRowDomId}
        placeholder="名前・説明で探す"
        value={model.query}
        className={styles["auto-memory-search-input"]}
        onChange={model.onQueryChange}
        onKeyDown={model.onSearchKeyDown}
      />
      <span className={styles["auto-memory-search-tail"]} data-visible={searching}>
        <span className={styles["auto-memory-search-count"]}>
          {`${String(model.matchCount)}件`}
        </span>
        <button
          type="button"
          className={styles["auto-memory-search-clear"]}
          aria-label="語を消す"
          tabIndex={searching ? 0 : -1}
          onMouseDown={(event) => {
            event.preventDefault()
          }}
          onClick={() => {
            model.onQueryChange("")
          }}
        >
          <CloseIcon />
        </button>
      </span>
    </Surface>
  )
}
