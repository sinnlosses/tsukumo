// 探す欄と、掛かっている札の絞り込み。

import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import type { ArchiveFilter } from "../../domain/archive-filter.ts"
import styles from "./archive-search.module.css"

export function ArchiveSearch(props: {
  readonly filter: ArchiveFilter
  readonly onChange: (filter: ArchiveFilter) => void
}): ReactElement {
  const { filter } = props
  const { epic, project } = filter
  return (
    <div className={styles["search"]}>
      <TextField
        element="input"
        id="report-archive-search"
        className=""
        label="レポートを探す"
        placeholder="ID・題・結論で探す"
        value={filter.word}
        onChange={(word) => props.onChange({ ...filter, word })}
      />
      {(epic !== undefined || project !== undefined) && (
        <div className={styles["active"]}>
          {epic !== undefined && (
            <ActiveFilter
              label={epic.title}
              onRemove={() => props.onChange({ ...filter, epic: undefined })}
            />
          )}
          {project !== undefined && (
            <ActiveFilter
              label={project}
              onRemove={() => props.onChange({ ...filter, project: undefined })}
            />
          )}
        </div>
      )}
    </div>
  )
}

function ActiveFilter(props: {
  readonly label: string
  readonly onRemove: () => void
}): ReactElement {
  return (
    <Button
      variant="secondary"
      size="label"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      ariaLabel={`${props.label} の絞り込みを外す`}
      className=""
      onClick={props.onRemove}
    >
      {props.label} ×
    </Button>
  )
}
