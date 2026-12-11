// 送信⇄中断のボタンと経過/所要の表示の器。
//
// `<Composer>` の `<form>` の中に置くことを前提にする。
// 送るほう（`action.kind === "send"`）は `type="submit"` で、押すと Composer の `onSubmit` がそのまま依頼を送る。
// `holdingPress` のあいだは見た目をそのまま、押しても何もしない `type="button"` にする（送信は form を送らず、中断は `onInterrupt` を呼ばない）。

import { ArrowUp, Square } from "lucide-react"
import type { ReactElement, ReactNode } from "react"

import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { RoundButton, type RoundButtonProps } from "../../../../ui/round-button/round-button.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./dispatch.module.css"
import type { PhoneTurnActionModel } from "./hooks/use-phone-turn-action.ts"
import type { TurnStatusModel } from "./hooks/use-turn-status.ts"

/** 送信と中断の円形のボタンの中の絵の一辺（px）。 */
const ACTION_ICON_SIZE = 16

const PHONE_STOP_LABEL = "止める"
const PHONE_KEEP_LABEL = "続ける"
const PHONE_CONFIRM_LABEL = "作業を止めるか確かめる"

const HELD_PRESS = {
  kind: "press",
  onClick: () => {},
} as const satisfies RoundButtonProps["action"]

export function PresentationalPhoneTurnAction(props: PhoneTurnActionModel): ReactElement {
  if (props.kind === "send") {
    return (
      <div className={styles["phone-turn-action"]}>
        <RoundButton
          action={{ kind: "submit" }}
          ariaLabel={props.label}
          title={props.title}
          disabled={props.disabled}
          emphasis={props.emphasis}
          className=""
        >
          <ArrowUp size={ACTION_ICON_SIZE} strokeWidth={2.4} aria-hidden="true" />
        </RoundButton>
      </div>
    )
  }
  return (
    <>
      <div className={styles["phone-turn-action"]}>
        <RoundButton
          action={{ kind: "press", onClick: props.onAsk }}
          ariaLabel={props.label}
          title={props.title}
          disabled={props.disabled}
          emphasis="neutral"
          className=""
        >
          <Square size={ACTION_ICON_SIZE} strokeWidth={2} fill="currentColor" aria-hidden="true" />
        </RoundButton>
      </div>
      {props.confirming && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className={styles["phone-turn-cover"]}
            onClick={props.onKeep}
          />
          <div
            role="group"
            aria-label={PHONE_CONFIRM_LABEL}
            className={styles["phone-turn-confirm"]}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation()
                props.onKeep()
              }
            }}
          >
            <Surface
              tone="surface"
              space="none"
              radius="xl"
              shadow="none"
              className={styles["phone-turn-confirm-face"]}
            >
              <button
                type="button"
                aria-disabled={props.disabled}
                title={props.title}
                className={styles["phone-turn-confirm-stop"]}
                onClick={props.onStop}
              >
                {PHONE_STOP_LABEL}
              </button>
              <button
                type="button"
                autoFocus
                className={styles["phone-turn-confirm-keep"]}
                onClick={props.onKeep}
              >
                {PHONE_KEEP_LABEL}
              </button>
            </Surface>
          </div>
        </>
      )}
    </>
  )
}

type PresentationalTurnStatusProps = TurnStatusModel & {
  /** 経過の右、送信⇄中断の左に挟むもの（道具の行の「新規」）。 */
  readonly betweenElapsedAndAction: ReactNode
}

export function PresentationalTurnStatus(props: PresentationalTurnStatusProps): ReactElement {
  return (
    <HStack
      element="div"
      name={{ kind: "none" }}
      gap="md"
      align="center"
      justify="start"
      wrap="nowrap"
      className={styles["dispatch-row"]}
    >
      {/* API の知らせ（再試行中・利用上限・失敗の理由）。行に出すのは短い字だけで、全文は `title` で読ませる。
          `role="status"` で、変わったことを支援技術にも伝える。 */}
      {props.notice.kind === "shown" && (
        <Text
          element="span"
          size="secondary"
          tone={props.notice.tone === "warn" ? "state-warn" : "state-ng"}
          weight="inherit"
          className={styles["dispatch-notice"]}
        >
          <span role="status" title={props.notice.detail}>
            {props.notice.label}
          </span>
        </Text>
      )}
      {props.elapsed.kind === "shown" && (
        <Text
          element="span"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["dispatch-elapsed-row"]}
        >
          <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
            {props.elapsed.label}
          </Text>{" "}
          <Text
            element="span"
            size="inherit"
            tone="ink"
            weight="inherit"
            className={styles["dispatch-elapsed"]}
          >
            {props.elapsed.text}
          </Text>
        </Text>
      )}
      {props.betweenElapsedAndAction}
      <div className={styles["dispatch-action"]}>
        {props.action.kind === "interrupt" ? (
          <RoundButton
            action={
              props.action.holdingPress
                ? HELD_PRESS
                : { kind: "press", onClick: props.action.onInterrupt }
            }
            ariaLabel={props.action.label}
            title={props.action.title}
            disabled={props.action.disabled}
            emphasis="neutral"
            className=""
          >
            <Square
              size={ACTION_ICON_SIZE}
              strokeWidth={2}
              fill="currentColor"
              aria-hidden="true"
            />
          </RoundButton>
        ) : (
          <RoundButton
            action={props.action.holdingPress ? HELD_PRESS : { kind: "submit" }}
            ariaLabel={props.action.label}
            title={props.action.title}
            disabled={props.action.disabled}
            emphasis={props.action.emphasis}
            className=""
          >
            <ArrowUp size={ACTION_ICON_SIZE} strokeWidth={2.4} aria-hidden="true" />
          </RoundButton>
        )}
      </div>
    </HStack>
  )
}
