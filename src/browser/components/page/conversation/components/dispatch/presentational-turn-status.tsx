// 中断・送信・「新規」のボタンと経過/所要の表示の器。
//
// `<Composer>` の `<form>` の中に置くことを前提にする。
// 送るほう（`action.kind === "send"`）は `type="submit"` で、押すと Composer の `onSubmit` がそのまま依頼を送る。
// `holdingPress` のあいだは見た目をそのまま、押しても何もしない `type="button"` にする（送信は form を送らず、中断は `onInterrupt` を呼ばず、「新規」は始めない）。

import { ArrowUp, Plus, Square } from "lucide-react"
import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { RoundButton, type RoundButtonProps } from "../../../../ui/round-button/round-button.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./dispatch.module.css"
import { NEW_SESSION_LABEL, type ComposerModel } from "./hooks/use-composer.ts"
import type { PhoneTurnActionModel } from "./hooks/use-phone-turn-action.ts"
import type { TurnStatusModel } from "./hooks/use-turn-status.ts"

/** 送信と中断の円形のボタンの中の絵の一辺（px）。 */
const ACTION_ICON_SIZE = 16
/** 「新規」の席のボタンの中の絵の一辺（px）。 */
const SEAT_ICON_SIZE = 14

/** 「新規」の席が中断でないときのボタン。 */
export type NewSessionButton = ComposerModel["newSession"] & {
  readonly variant: "secondary" | "warning"
}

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
              <Button
                variant="destructive"
                size="secondary"
                pressed="none"
                disabled={props.disabled}
                disclosure={{ kind: "none" }}
                title={props.title}
                className={styles["phone-turn-confirm-stop"]}
                onClick={props.onStop}
              >
                <Text element="span" size="secondary" tone="inherit" weight="normal" className="">
                  {PHONE_STOP_LABEL}
                </Text>
              </Button>
              <Button
                variant="outline"
                size="secondary"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                hasMountFocus
                className={styles["phone-turn-confirm-keep"]}
                onClick={props.onKeep}
              >
                <Text element="span" size="secondary" tone="inherit" weight="normal" className="">
                  {PHONE_KEEP_LABEL}
                </Text>
              </Button>
            </Surface>
          </div>
        </>
      )}
    </>
  )
}

type PresentationalTurnStatusProps = TurnStatusModel & {
  readonly newSession: NewSessionButton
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
      <SeatButton seat={props.seat} newSession={props.newSession} />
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

/**
 * 経過の右、円の左の席のボタン。
 * 中断と「新規」で同じ位置の `Button` にして、DOM の button を使い回させる。
 */
function SeatButton({
  seat,
  newSession,
}: Pick<PresentationalTurnStatusProps, "seat" | "newSession">): ReactElement {
  return seat.kind === "interrupt" ? (
    <Button
      variant="secondary"
      size="secondary"
      pressed="none"
      disabled={seat.disabled}
      ariaLabel={seat.label}
      disclosure={{ kind: "none" }}
      title={seat.title}
      className={styles["dispatch-new-session"]}
      onClick={seat.holdingPress ? ignorePress : seat.onInterrupt}
    >
      <Square size={SEAT_ICON_SIZE} strokeWidth={2} fill="currentColor" aria-hidden="true" />
      <span className={styles["dispatch-new-session-label"]}>{seat.label}</span>
    </Button>
  ) : (
    <Button
      variant={newSession.variant}
      size="secondary"
      pressed="none"
      disabled={newSession.disabled}
      ariaLabel={NEW_SESSION_LABEL}
      disclosure={{ kind: "none" }}
      title={newSession.title}
      className={styles["dispatch-new-session"]}
      onClick={seat.holdingPress ? ignorePress : newSession.onStart}
    >
      <Plus size={SEAT_ICON_SIZE} strokeWidth={2} aria-hidden="true" />
      <span className={styles["dispatch-new-session-label"]}>新規</span>
    </Button>
  )
}

function ignorePress(): void {}
