// tsukumo がいま何をしているかの語と印。

import { DEFAULT_CHARACTER_NAME } from "../../domain/portrait-appearance.ts"
import { useSession, useTurnRunning } from "../../stores/session.ts"
import { WORK_WORD_LABEL, type CurrentWorkState } from "./current-work-state.ts"

export type CurrentWork = {
  readonly state: CurrentWorkState
  readonly wordLabel: string
  /** 印（○ / ●）。依頼待ちは中抜きだが、雑談中の依頼待ちだけ埋める（{@link chatIdle}）。 */
  readonly mark: "○" | "●"
  /**
   * 雑談中の依頼待ちか。
   * true のときだけ `wordLabel` が「<名前>とおしゃべり中」になり、印と字の色が `--accent` に変わる（CSS の `[data-chat-idle="true"]`）。
   */
  readonly chatIdle: boolean
}

export function useCurrentWork(): CurrentWork {
  const endedReason = useSession((session) => session.state.endedReason)
  const pending = useSession((session) => session.state.pending)
  const turnInProgress = useTurnRunning()
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const diaryWriting = useSession((session) => session.state.diaryWriting)
  const chatMode = useSession((session) => session.state.chatMode)
  const characterName = useSession((session) => session.state.character?.name)

  const state: CurrentWorkState =
    endedReason !== undefined
      ? "stopped"
      : pending.length > 0
        ? "pending"
        : turnInProgress
          ? "running"
          : diaryWriting.kind === "writing"
            ? "diary"
            : backgroundTasks.length > 0
              ? "background"
              : "idle"

  // 雑談中の依頼待ちだけ「<名前>とおしゃべり中」に変える。
  // 答え待ち・作業中・止まっているは、雑談中でもそのまま意味を持つ語なので変えない。
  const chatIdle = state === "idle" && chatMode

  return {
    state,
    wordLabel: chatIdle
      ? `${characterName ?? DEFAULT_CHARACTER_NAME}とおしゃべり中`
      : WORK_WORD_LABEL[state],
    mark: state === "idle" && !chatIdle ? "○" : "●",
    chatIdle,
  }
}
