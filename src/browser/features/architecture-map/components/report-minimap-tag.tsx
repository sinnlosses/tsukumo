// 伸ばした大の箱の中に、変えた中の箱を「名前 件数」の札で並べる。
// 札を押すと中の箱の ID を渡す。超えた分は押せない「ほか n つ」の字で末尾に置く。

import type { KeyboardEvent, ReactElement } from "react"

import { isActivationKey } from "../../../utils/activation-key.ts"
import type { MiddleTags } from "../domain/report-middle-tag.ts"
import {
  MIDDLE_TAG_FONT,
  middleTagLayoutOf,
  type MiddleTagRow,
  middleTagTextOf,
} from "../domain/report-minimap-tag.ts"
import styles from "./report-minimap-tag.module.css"

export function MiddleTagList(props: {
  readonly middle: MiddleTags
  readonly rect: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
  readonly selectedId?: string
  readonly onSelect: (middleId: string) => void
}): ReactElement {
  const layout = middleTagLayoutOf(props.middle, props.rect)
  return (
    <g data-middle-tags>
      {layout.rows.map((row) => (
        <MiddleTagButton
          key={row.tag.id}
          row={row}
          selected={row.tag.id === props.selectedId}
          onSelect={props.onSelect}
        />
      ))}
      {layout.rest !== undefined && (
        <text
          x={layout.rest.x}
          y={layout.rest.baseline}
          fontSize={MIDDLE_TAG_FONT}
          className={styles["rest"]}
          data-middle-rest
        >
          {`ほか ${String(props.middle.rest)} つ`}
        </text>
      )}
    </g>
  )
}

function MiddleTagButton(props: {
  readonly row: MiddleTagRow
  readonly selected: boolean
  readonly onSelect: (middleId: string) => void
}): ReactElement {
  const { row } = props
  const text = middleTagTextOf(row)
  const select = () => {
    props.onSelect(row.tag.id)
  }
  const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (isActivationKey(event.key)) {
      event.preventDefault()
      select()
    }
  }
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={row.tag.title}
      aria-pressed={props.selected}
      data-middle-tag={row.tag.id}
      data-selected={props.selected}
      data-change={row.tag.count.other === 0 ? "added" : "modified"}
      className={styles["tag"]}
      onClick={select}
      onKeyDown={onKeyDown}
      // 地の部分のドラッグ（移動）へ押下を渡さない
      onPointerDown={(event) => {
        event.stopPropagation()
      }}
    >
      <rect
        x={row.x - 2}
        y={row.y - 2}
        width={row.width + 4}
        height={row.height + 4}
        rx={5}
        className={styles["tag-ring"]}
      />
      <rect
        x={row.x}
        y={row.y}
        width={row.width}
        height={row.height}
        rx={3}
        className={styles["tag-body"]}
      />
      <text fontSize={MIDDLE_TAG_FONT} className={styles["tag-text"]}>
        {row.lines.map((line, index) => (
          <tspan key={`${String(index)}:${line}`} x={text.x} y={text.baselines[index]}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  )
}
