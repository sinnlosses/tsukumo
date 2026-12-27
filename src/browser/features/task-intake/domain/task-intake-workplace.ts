// 受付の欄の作業先。候補から選択欄の値・表示名・選ばれている1件を決める。

import type { SessionSlot } from "../../../../shared/session/session-slot.ts"
import type {
  TaskIntakeRequestWorkplace,
  TaskIntakeWorkplace,
} from "../../../../shared/task-intake/task-intake.ts"

/** 利用者が選んだ作業先。候補が配り直されても同じ1件を指せる形で持つ。 */
export type ChosenWorkplace = Pick<TaskIntakeWorkplace, "home" | "workRepo">

export function workplaceKeyOf({ home, workRepo }: ChosenWorkplace): string {
  return JSON.stringify([home, workRepo ?? ""])
}

export function workplaceNameOf({ homeName, workRepo }: TaskIntakeRequestWorkplace): string {
  return workRepo ?? homeName
}

/**
 * 利用者が選んでいなければ、描いているセッションの作業先。
 * 選んだ作業先が候補から消えたら、別の作業先へ登録しないよう未選択にする。
 */
export function selectedWorkplaceOf(
  workplaces: readonly TaskIntakeWorkplace[],
  chosen?: ChosenWorkplace,
  shownSlot?: SessionSlot,
): TaskIntakeWorkplace | undefined {
  if (chosen !== undefined) {
    return workplaces.find((one) => workplaceKeyOf(one) === workplaceKeyOf(chosen))
  }
  return shownSlot === undefined
    ? undefined
    : workplaces.find((one) => one.slots.includes(shownSlot))
}
