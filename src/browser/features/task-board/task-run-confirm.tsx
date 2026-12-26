// 「このタスクを実行しますか」の確認。
// OK まで行くと、頼む口の文面（`taskRunStandingOf`）を入力欄を経由せずに dispatch する（`<Composer>` の下書きには触らない）。
// 送ったあとは、サーバから返る `request` イベントがメインビューに依頼として並ぶので、打ったのと同じ見え方になる。
//
// 頼めるかと文面は、描くたびにいまのタスクの一覧から決め直す。頼めなくなったら理由を出して主ボタンを出さず、一覧が戻ればまた押せる。
// 確認を開いたあとにターンが始まったら、理由を出して主ボタンを出さない。
// 送信の口（`<Composer>` の `submit`）は進行中なら黙って送らないので、ここで黙って消えると「押したのに何も起きない」になる。

import type { ReactElement } from "react"

import {
  ConfirmDialog,
  ConfirmDialogCode,
} from "../../components/ui/confirm-dialog/confirm-dialog.tsx"
import { SendIcon } from "../../components/ui/icon/icon.tsx"
import { currentGearPreferences } from "../../stores/gear-preference-seed.ts"
import { useSession, useTurnRunning } from "../../stores/session.ts"
import { startableEpicTaskIdsOf } from "./domain/task-epic.ts"
import type { TaskRunConfirmOutcome } from "./domain/task-run-confirm-outcome.ts"
import {
  taskRunStandingOf,
  type TaskRequest,
  type TaskRunRefusal,
  type TaskRunTarget,
} from "./domain/task-run-prompt.ts"

export type { TaskRunConfirmOutcome } from "./domain/task-run-confirm-outcome.ts"

type TaskRunConfirmProps = {
  /** 頼みの対象と種類。 */
  readonly target: TaskRunTarget
  /**
   * 送ったあと・送らずに閉じたあとのどちらでも呼ばれる（開いているかは呼び出し側が持つ）。
   * タスクのモーダルから開いたときは、`sent` でモーダルも閉じる。
   * 閉じないと、メインビューに並んだ依頼が画面いっぱいのモーダルに隠れて「押したのに何も起きない」に見える。
   */
  readonly onClose: (outcome: TaskRunConfirmOutcome) => void
}

/**
 * 開いた状態で組み立てられる `<dialog>`。タスクのモーダルの上に重ねて開く。
 * Esc はいちばん上（この確認）だけを閉じる。
 * モーダルを閉じてから出す形にすると、断ったあとに一覧へ戻れない。
 */
export function TaskRunConfirm(props: TaskRunConfirmProps): ReactElement {
  const dispatch = useSession((session) => session.dispatch)
  const tasks = useSession((session) => session.state.tasks)
  const turnInProgress = useTurnRunning()
  const { target } = props
  const standing = taskRunStandingOf(target, tasks, currentGearPreferences().launchSkill)
  // エピックの頼みは着手の頼みと同じ形の主ボタンにする。
  const requestKind = target.kind === "epic" ? "start" : target.request.kind

  const dismiss = (): void => {
    props.onClose("dismissed")
  }

  return (
    <ConfirmDialog
      ariaLabel="タスクの実行"
      heading={headingOf(target)}
      note={
        standing.kind === "refused" ? (
          refusalNoteOf(standing.refusal)
        ) : turnInProgress ? (
          "いまターンが動いているので送れない。終わってからもう一度押す。"
        ) : (
          <>
            {target.kind === "epic" && tasks.kind === "known" && (
              <>
                {epicTargetsNoteOf(startableEpicTaskIdsOf(tasks.items, target.epic.id))}
                <br />
              </>
            )}
            <ConfirmDialogCode>{standing.prompt}</ConfirmDialogCode> が実行されます。
          </>
        )
      }
      cancelLabel="キャンセル"
      {...(standing.kind === "requestable" &&
        !turnInProgress && {
          confirm: {
            label: OK_LABEL_OF[requestKind],
            ...(requestKind !== "sort" && { icon: <SendIcon /> }),
            tone: "default",
            onPress: () => {
              void dispatch.session.prompt({ text: standing.prompt, images: [] })
              props.onClose("sent")
            },
          },
        })}
      onClose={dismiss}
    />
  )
}

const HEADING_OF = {
  start: "を実行しますか",
  plan: "の計画を頼みますか",
  drop: "の却下を頼みますか",
} satisfies Record<Exclude<TaskRequest["kind"], "sort">, string>

function epicTargetsNoteOf(ids: readonly string[]): string {
  return `着手できる ${String(ids.length)} 件（${ids.join("・")}）を進めます。`
}

function headingOf(target: TaskRunTarget): string {
  if (target.kind === "epic") {
    return `${target.epic.id}「${target.epic.title}」を進めますか`
  }
  if (target.kind === "sort") {
    return `ドラフト ${target.request.plans.length + target.request.drops.length} 件を仕分けますか`
  }
  return `${target.taskId} ${HEADING_OF[target.request.kind]}`
}

const OK_LABEL_OF = {
  start: "頼む",
  plan: "頼む",
  drop: "頼む",
  sort: "仕分ける",
} satisfies Record<TaskRequest["kind"], string>

const REFUSAL_OF = {
  vanished: "は一覧から消えたので送れない。",
  started: "は着手済みになったので送れない。",
  finished: "は済んだので送れない。",
  changed: "は頼めない状態に変わったので送れない。",
} satisfies Record<Exclude<TaskRunRefusal["kind"], "unreadable">, string>

function refusalNoteOf(refusal: TaskRunRefusal): string {
  if (refusal.kind === "unreadable") {
    return "タスクの一覧が読めないので送れない。読めるようになれば押せる。"
  }
  return `${refusal.taskId} ${REFUSAL_OF[refusal.kind]}`
}
