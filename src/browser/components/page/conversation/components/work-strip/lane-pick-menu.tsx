// 進み具合のプログレスバーの頭の、レーンを選ぶプルダウン。口は選んだレーンの状態の印・タスク ID・ほかのレーンの数「+n」・山形。
// 広い画面は口の下に重なる一覧（行は1行）、狭い画面は下から上がる板（行は題とフェーズの2行）で出す。

import type { ReactElement } from "react"

import { ChevronRightIcon } from "../../../../ui/icon/icon.tsx"
import { OptionMenu } from "../../../../ui/option-menu/option-menu.tsx"
import type { LanePickOption } from "./domain/lane-pick-option.ts"
import type { WorkStripLanePick } from "./hooks/use-work-strip.ts"
import { LaneMark } from "./lane-mark.tsx"
import styles from "./work-strip.module.css"

const MENU_LABEL = "レーンを選ぶ"

export function LanePickMenu(props: {
  readonly pick: Extract<WorkStripLanePick, { readonly kind: "lanes" }>
  readonly presentation: "popover" | "bottom-sheet"
}): ReactElement {
  const { pick, presentation } = props
  const { selected, others } = pick
  return (
    <OptionMenu
      label={MENU_LABEL}
      triggerLabel={`${MENU_LABEL}（いま ${selected.taskId}、${selected.statusLabel}。ほかのレーン ${String(others?.count ?? 0)}件）`}
      trigger={
        <>
          <LaneMark mark={selected.mark} />
          <span className={styles["work-strip-lane-pick-id"]}>{selected.taskId}</span>
          {others !== undefined && (
            <span className={styles["work-strip-lane-more"]} data-mark={others.mark}>
              <LaneMark mark={others.mark} />+{others.count}
            </span>
          )}
          <span aria-hidden="true" className={styles["work-strip-lane-pick-chevron"]}>
            <ChevronRightIcon />
          </span>
        </>
      }
      presentation={presentation}
      items={pick.options.map((option) => ({
        key: option.taskId,
        mark: <LaneMark mark={option.mark} />,
        label: <OptionHead option={option} inline={presentation === "popover"} />,
        description: presentation === "popover" ? "" : <OptionPhase option={option} />,
        selected: option.selected,
        onSelect: () => {
          pick.onPick(option.taskId)
        },
      }))}
      className={styles["work-strip-lane-pick"]}
    />
  )
}

/** 行の頭（タスク ID・題。状態の印は行の印に置く）。`inline` は広い画面の1行の行で、フェーズの名前と位置も同じ行に並べる。 */
function OptionHead(props: {
  readonly option: LanePickOption
  readonly inline: boolean
}): ReactElement {
  const { option } = props
  return (
    <span className={styles["work-strip-lane-option"]} data-selected={option.selected}>
      <span className={styles["work-strip-lane-option-id"]}>{option.taskId}</span>
      <span className={styles["work-strip-lane-option-title"]}>{option.title}</span>
      {props.inline && <OptionPhase option={option} />}
    </span>
  )
}

function OptionPhase(props: { readonly option: LanePickOption }): ReactElement {
  const { option } = props
  return (
    <span className={styles["work-strip-lane-option-phase"]}>
      <span className={styles["work-strip-lane-option-stage"]}>{option.phaseName}</span>
      {option.position !== "" && (
        <span className={styles["work-strip-lane-option-position"]}>{option.position}</span>
      )}
    </span>
  )
}
