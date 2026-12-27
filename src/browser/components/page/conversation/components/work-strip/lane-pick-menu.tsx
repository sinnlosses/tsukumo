// 「ほか」のボタンと、押すと開く全部のレーンの一覧。
// 広い画面は口の下に重なる一覧（行はレーンの1行の部品）、狭い画面は下から上がる板（行は題とフェーズの2行）で出す。

import type { ReactElement } from "react"

import { OptionMenu } from "../../../../ui/option-menu/option-menu.tsx"
import type { LanePickOption } from "./domain/lane-pick-option.ts"
import { laneSectionOriginOf } from "./domain/lane-section.ts"
import { type LaneTab, moreSummaryOf } from "./domain/lane-tab.ts"
import type { WorkStripLanePick } from "./hooks/use-work-strip.ts"
import { LaneMark } from "./lane-mark.tsx"
import { LaneMoreFace } from "./lane-more-face.tsx"
import { LaneRow, laneIdCharsOf } from "./lane-row.tsx"
import styles from "./work-strip.module.css"

const MENU_LABEL = "レーンを選ぶ"

export function LanePickMenu(props: {
  readonly pick: Extract<WorkStripLanePick, { readonly kind: "lanes" }>
  /** 上段に収まらず、タブに出していないレーン。 */
  readonly hidden: readonly LaneTab[]
  readonly form: "counts" | "plain"
  readonly presentation: "popover" | "bottom-sheet"
}): ReactElement {
  const { pick, hidden, form, presentation } = props
  const idChars = laneIdCharsOf(pick.options)
  const hasCarried = pick.sections.some((section) => section.head.kind === "carried")
  return (
    <OptionMenu
      label={MENU_LABEL}
      triggerLabel={`${MENU_LABEL}（${moreSummaryOf(hidden)}）`}
      trigger={
        <LaneMoreFace hidden={hidden} form={form} compact={presentation === "bottom-sheet"} />
      }
      presentation={presentation}
      items={pick.sections.flatMap((section) => {
        const origin = laneSectionOriginOf(section.head)
        const group = origin === "" ? section.head.heading : `${section.head.heading}  ${origin}`
        return section.options.map((option) => ({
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
          ...(hasCarried ? { group } : {}),
        }))
      })}
      className={styles["work-strip-lane-more"]}
    />
  )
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
