// 進み具合のプログレスバーの頭の、レーンを選ぶプルダウン。口は選んだレーンのタスク ID・ほかのレーンの印の並び・山形。
// 広い画面は口の下に重なる一覧（行はレーンの1行の部品）、狭い画面は下から上がる板（行は題とフェーズの2行）で出す。

import type { ReactElement } from "react"

import { ChevronRightIcon } from "../../../../ui/icon/icon.tsx"
import { OptionMenu } from "../../../../ui/option-menu/option-menu.tsx"
import type { LanePickOption, OtherLaneMark } from "./domain/lane-pick-option.ts"
import type { WorkStripLanePick } from "./hooks/use-work-strip.ts"
import { LaneMark } from "./lane-mark.tsx"
import { LaneRow, laneIdCharsOf } from "./lane-row.tsx"
import styles from "./work-strip.module.css"

const MENU_LABEL = "レーンを選ぶ"

export function LanePickMenu(props: {
  readonly pick: Extract<WorkStripLanePick, { readonly kind: "lanes" }>
  readonly presentation: "popover" | "bottom-sheet"
}): ReactElement {
  const { pick, presentation } = props
  const { selected, others } = pick
  const idChars = laneIdCharsOf(pick.options)
  return (
    <OptionMenu
      label={MENU_LABEL}
      triggerLabel={`${MENU_LABEL}（いま ${selected.taskId}、${selected.statusLabel}。${others?.summary ?? "ほかのレーンなし"}）`}
      trigger={
        <>
          <span className={styles["work-strip-lane-pick-id"]}>{selected.taskId}</span>
          {others !== undefined && (
            <span aria-hidden="true" className={styles["work-strip-lane-others"]}>
              {others.marks.map((mark) => (
                <OtherMark key={mark.taskId} mark={mark} />
              ))}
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
        mark: presentation === "popover" ? "" : <LaneMark mark={option.mark} />,
        label:
          presentation === "popover" ? (
            <LaneRow row={option} idChars={idChars} reserveCheck={!option.selected} />
          ) : (
            <OptionHead option={option} />
          ),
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

function OtherMark(props: { readonly mark: OtherLaneMark }): ReactElement {
  const { mark } = props
  if (mark.kind === "bar") {
    return (
      <span className={styles["work-strip-lane-bar"]} data-mark="bar">
        <span
          className={styles["work-strip-lane-bar-fill"]}
          style={{ inlineSize: `${String(Math.round(mark.fill * 100))}%` }}
        />
      </span>
    )
  }
  return <LaneMark mark={mark.kind} />
}

/** 狭い画面の板の行の頭（タスク ID・題。状態の印は行の印に置く）。 */
function OptionHead(props: { readonly option: LanePickOption }): ReactElement {
  const { option } = props
  return (
    <span className={styles["work-strip-lane-option"]} data-selected={option.selected}>
      <span className={styles["work-strip-lane-option-id"]}>{option.taskId}</span>
      <span className={styles["work-strip-lane-option-title"]}>{option.title}</span>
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
