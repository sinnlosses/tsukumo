// 受付の欄の入力・作業先の選択・送信。⌘⏎ は受付にだけ届き、会話の入力欄には影響しない。

import { type KeyboardEvent, type ReactElement, useId } from "react"

import {
  MAX_TASK_INTAKE_TEXT_LENGTH,
  type TaskIntakeWorkplace,
} from "../../../../shared/task-intake/task-intake.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { Kbd } from "../../../components/ui/kbd/kbd.tsx"
import { Select } from "../../../components/ui/select/select.tsx"
import { TextField } from "../../../components/ui/text-field/text-field.tsx"
import { shownSlotOf, useSessionOverview } from "../../../stores/session-overview.ts"
import { useSession } from "../../../stores/session.ts"
import { isComposingKey } from "../../../utils/composing-key.ts"
import {
  selectedWorkplaceOf,
  workplaceKeyOf,
  workplaceNameOf,
} from "../domain/task-intake-workplace.ts"
import { useTaskIntakeForm } from "../stores/task-intake-form.ts"
import styles from "./task-intake-form.module.css"

const PLACEHOLDER = "例: 一覧に『最近触った順』の並べ替えが欲しい"

export function TaskIntakeForm(props: {
  readonly workplaces: readonly TaskIntakeWorkplace[]
}): ReactElement {
  const textId = useId()
  const workplaceId = useId()
  const text = useTaskIntakeForm((form) => form.text)
  const chosen = useTaskIntakeForm((form) => form.chosen)
  const sending = useTaskIntakeForm((form) => form.sending)
  const setText = useTaskIntakeForm((form) => form.setText)
  const choose = useTaskIntakeForm((form) => form.choose)
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const selected = selectedWorkplaceOf(props.workplaces, chosen, shownSlot)
  const tooLong = text.length > MAX_TASK_INTAKE_TEXT_LENGTH
  const sendable =
    !sending && !tooLong && text.trim() !== "" && selected !== undefined && shownSlot !== undefined

  const send = async (): Promise<void> => {
    if (!sendable) {
      return
    }
    const { home, workRepo } = selected
    useTaskIntakeForm.getState().startSending()
    const result = await dispatchAwaited((client) =>
      client.taskIntake.submit({
        text,
        workplace: { home, ...(workRepo !== undefined && { workRepo }) },
        voiceSlot: shownSlot,
      }),
    )
    useTaskIntakeForm.getState().finishSending(text, result.kind === "ok")
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (
      event.key !== "Enter" ||
      !(event.metaKey || event.ctrlKey) ||
      isComposingKey(event.nativeEvent)
    ) {
      return
    }
    event.preventDefault()
    void send()
  }

  return (
    <>
      <TextField
        element="textarea"
        id={textId}
        label="受付の依頼"
        className={styles["text"]}
        value={text}
        placeholder={PLACEHOLDER}
        onChange={setText}
        onTextAreaKeyDown={onKeyDown}
      />
      {tooLong && (
        <p className={styles["too-long"]} role="status">
          {`${String(MAX_TASK_INTAKE_TEXT_LENGTH)}字まで（今 ${String(text.length)}字）`}
        </p>
      )}
      <div className={styles["foot"]}>
        <div className={styles["workplace"]}>
          <span aria-hidden="true">作業先</span>
          <Select
            id={workplaceId}
            ariaLabel="作業先"
            frameClassName={styles["select-frame"] ?? ""}
            className={styles["select"] ?? ""}
            value={selected === undefined ? "" : workplaceKeyOf(selected)}
            placeholder="選択する"
            options={props.workplaces.map((one) => ({
              value: workplaceKeyOf(one),
              label: workplaceNameOf(one),
            }))}
            disabled={false}
            onChange={(key) => {
              const next = props.workplaces.find((one) => workplaceKeyOf(one) === key)
              if (next !== undefined) {
                choose(next)
              }
            }}
          />
        </div>
        <span className={styles["keys"]}>
          <Kbd keys="mod+enter" />
        </span>
        <Button
          variant="secondary"
          size="label"
          pressed="none"
          disabled={!sendable}
          disclosure={{ kind: "none" }}
          {...(selected?.publishesToIssue === true && {
            title: "題と要約が GitHub の Issue に掲載される",
          })}
          className={styles["send"] ?? ""}
          onClick={() => {
            void send()
          }}
        >
          受付へ
        </Button>
      </div>
    </>
  )
}
