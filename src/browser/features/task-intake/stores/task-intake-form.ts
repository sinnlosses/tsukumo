// 受付の欄の送信前の文・選んだ作業先・送信中かどうか。
// 引き出しとドックは閉じると中身を外すので部品の外に持つ。会話の内容なので `localStorage` には置かない。

import { create } from "zustand"

import type { ChosenWorkplace } from "../domain/task-intake-workplace.ts"

type TaskIntakeFormState = {
  readonly text: string
  /** 利用者が選ぶまでは無い。 */
  readonly chosen?: ChosenWorkplace
  readonly sending: boolean
  readonly setText: (text: string) => void
  readonly choose: (workplace: ChosenWorkplace) => void
  readonly startSending: () => void
  /** 受理されたら、送った文が欄に残っているときだけ欄を空にする。 */
  readonly finishSending: (sentText: string, accepted: boolean) => void
}

export const useTaskIntakeForm = create<TaskIntakeFormState>()((set, get) => ({
  text: "",
  sending: false,
  setText: (text) => {
    set({ text })
  },
  choose: ({ home, workRepo }) => {
    set({ chosen: { home, ...(workRepo !== undefined && { workRepo }) } })
  },
  startSending: () => {
    set({ sending: true })
  },
  finishSending: (sentText, accepted) => {
    const cleared = accepted && get().text === sentText
    set({ sending: false, ...(cleared && { text: "", chosen: undefined }) })
  },
}))
