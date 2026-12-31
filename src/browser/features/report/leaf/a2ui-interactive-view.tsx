// 操作できる部品（並べ替え・絞り込みのある `Table` と、絞り込みの値を選ぶ `ChoicePicker`）の React 実装。
// 操作の状態は面のデータモデルの `/view/<部品のID>/<キー>` に置き、イベントにも記録にも載せない。

import type { SurfaceModel } from "@a2ui/web_core/v0_9"
import clsx from "clsx"
import { type ReactElement, type ReactNode, useSyncExternalStore } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import {
  type FilterBadge,
  filteredRowOrder,
  isSortableTable,
  type TableSort,
  visibleRowOrder,
} from "../domain/a2ui-table-view.ts"
import { partViewPath } from "../domain/table-view.ts"
import { inlineHostClassName, InlineMarkdown } from "../markdown.tsx"
import { reportExportMark } from "../report-export-copy.ts"
import styles from "./leaf.module.css"
import { TableFigure } from "./table-leaf.tsx"

export type DataModel = SurfaceModel<never>["dataModel"]

type InteractiveTableProps = {
  readonly dataModel: DataModel
  readonly part: A2uiReportPart<"Table">
  /** 内容部品の図表番号・欄外注。整形で落ちた表は値を持たず、何も描かない。 */
  readonly value?: LeafValue
  readonly badges: readonly FilterBadge[]
}

/** 見出しのボタンで並べ替え、バッジで絞り込む表。使わない `Table` はここを通らない。 */
export function InteractiveTable(props: InteractiveTableProps): ReactElement {
  const { dataModel, part, value, badges } = props
  const sort = useDataPath<TableSort>(dataModel, partViewPath(part.id, "sort"))
  const filter =
    useDataPath<readonly string[]>(dataModel, partViewPath(part.id, "filter")) ?? NO_SELECTION
  const order =
    sort === undefined ? filteredRowOrder(part, filter) : visibleRowOrder(part, sort, filter)
  if (value === undefined) {
    return <></>
  }
  const filterColumnName =
    part.filterColumn === undefined ? undefined : part.columns[part.filterColumn]
  const badgeGroup =
    badges.length === 0 ? undefined : (
      <div
        role="group"
        aria-label="絞り込み"
        className={clsx(styles["interactive-view-group"], inlineHostClassName)}
        {...reportExportMark.drop}
      >
        {filterColumnName !== undefined && (
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["interactive-view-label"] ?? ""}
          >
            <InlineMarkdown text={filterColumnName} />
          </Text>
        )}
        {badges.map((badge) => {
          const on = filter.includes(badge.value)
          return (
            <Button
              key={badge.value}
              variant="outline"
              size="action"
              pressed={on ? "on" : "off"}
              disabled={false}
              disclosure={{ kind: "none" }}
              className={styles["interactive-view-button"]}
              onClick={() => {
                dataModel.set(
                  partViewPath(part.id, "filter"),
                  nextSelection(filter, badge.value, false),
                )
              }}
            >
              <ChoiceText>
                {badge.value}
                <span className={styles["interactive-view-count"]}>{badge.count}件</span>
              </ChoiceText>
            </Button>
          )
        })}
      </div>
    )
  return (
    <div>
      <TableFigure
        part={part}
        value={value}
        rowOrder={order}
        captionAside={badgeGroup}
        sorting={
          isSortableTable(part)
            ? {
                sort,
                onSort: (column) => {
                  dataModel.set(
                    partViewPath(part.id, "sort"),
                    sort === undefined ? { column, direction: "asc" } : nextSort(sort, column),
                  )
                },
              }
            : undefined
        }
      />
      {order.length === 0 && <p>該当する行はありません</p>}
    </div>
  )
}

type ChoicePickerProps = {
  readonly dataModel: DataModel
  readonly part: A2uiReportPart<"ChoicePicker">
}

/** 選択肢を押しボタンで並べ、選んだ値の並びを `value` の path に書く。path でない `value` はその並びを選択中として見せるだけ。 */
export function ChoicePicker(props: ChoicePickerProps): ReactElement {
  const { dataModel, part } = props
  const path = Array.isArray(part.value) ? undefined : part.value.path
  const bound = useDataPath<readonly string[]>(dataModel, path ?? "/")
  const fixed = Array.isArray(part.value) ? part.value : NO_SELECTION
  const selected = path === undefined ? fixed : Array.isArray(bound) ? bound : NO_SELECTION
  const multiple = part.variant === "multipleSelection"
  const label = typeof part.label === "string" ? part.label : undefined
  const selectedText = part.options
    .filter((option) => selected.includes(option.value))
    .map((option) => (typeof option.label === "string" ? option.label : option.value))
    .join("・")
  return (
    <div
      role="group"
      aria-label={label}
      className={styles["interactive-view-group"]}
      {...reportExportMark.value(label === undefined ? selectedText : `${label}: ${selectedText}`)}
    >
      {part.options.map((option) => {
        const on = selected.includes(option.value)
        return (
          <Button
            key={option.value}
            variant="outline"
            size="action"
            pressed={on ? "on" : "off"}
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["interactive-view-button"]}
            onClick={() => {
              if (path !== undefined) {
                dataModel.set(path, nextSelection(selected, option.value, multiple))
              }
            }}
          >
            <ChoiceText>
              {typeof option.label === "string" ? option.label : option.value}
            </ChoiceText>
          </Button>
        )
      })}
    </div>
  )
}

export function useDataPath<Value>(dataModel: DataModel, path: string): Value | undefined {
  return useSyncExternalStore(
    (onChange) => {
      const subscription = dataModel.subscribe(path, onChange)
      return () => {
        subscription.unsubscribe()
      }
    },
    () => dataModel.get<Value | undefined>(path),
  )
}

/** 選択肢のボタンの字。ボタンの枠つきの見た目は字の大きさを周りから継ぐので、ここで段を決める。 */
function ChoiceText(props: { readonly children: ReactNode }): ReactElement {
  return (
    <Text element="span" size="secondary" tone="inherit" weight="inherit" className="">
      {props.children}
    </Text>
  )
}

const NO_SELECTION: readonly string[] = []

/** 同じ列を押すたびに 昇順 → 降順 → 並べ替えなし。 */
function nextSort(current: TableSort, column: number): TableSort | undefined {
  if (current.column !== column) {
    return { column, direction: "asc" }
  }
  return current.direction === "asc" ? { column, direction: "desc" } : undefined
}

function nextSelection(
  selected: readonly string[],
  value: string,
  multiple: boolean,
): readonly string[] {
  if (selected.includes(value)) {
    return selected.filter((item) => item !== value)
  }
  return multiple ? [...selected, value] : [value]
}
