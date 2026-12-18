// 入力欄の上の帯（`ComposerBand`）を描く。帯が無いときは何も描かない。

import { useId, type ReactElement } from "react"

import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./dispatch.module.css"
import type { ComposerBand } from "./domain/composer-band.ts"

export function ComposerBandRow({ band }: { readonly band: ComposerBand }): ReactElement {
  return (
    <>
      {(band.kind === "disconnected" ||
        band.kind === "clear-dropped" ||
        band.kind === "prompt-too-long" ||
        band.kind === "send-during-turn" ||
        band.kind === "project-settings-skipped") && (
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="sm"
          align="center"
          justify="between"
          wrap="wrap"
          className={styles["dispatch-band"]}
        >
          <Text
            element="p"
            size="secondary"
            tone={band.kind === "disconnected" ? "state-ng" : "state-warn"}
            weight="inherit"
            className={styles["dispatch-band-text"]}
          >
            <span role="status">{band.text}</span>
          </Text>
        </HStack>
      )}
      {band.kind === "ended" && (
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="sm"
          align="center"
          justify="between"
          wrap="wrap"
          className={styles["dispatch-band"]}
        >
          <Text
            element="p"
            size="secondary"
            tone="state-ng"
            weight="inherit"
            className={styles["dispatch-band-text"]}
          >
            <span role="status">{band.text}</span>
          </Text>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["dispatch-band-jump"]}
            onClick={band.onRestart}
          >
            {RESTART_LABEL}
          </Button>
        </HStack>
      )}
      {band.kind === "new-session-return" && <NewSessionReturnRow band={band} />}
      {/* 答え待ちのあいだだけ出る帯（誰が何を待っているか）と、お伺いのカードへフォーカスを移す口。 */}
      {band.kind === "inquiry" && (
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="sm"
          align="center"
          justify="between"
          wrap="wrap"
          className={styles["dispatch-band"]}
        >
          <Text
            element="p"
            size="secondary"
            tone="state-warn"
            weight="inherit"
            className={styles["dispatch-band-text"]}
          >
            {band.text}
          </Text>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["dispatch-band-jump"]}
            title={JUMP_CONDITION_NOTE}
            ariaDescription={JUMP_CONDITION_NOTE}
            onClick={band.onJump}
          >
            {INQUIRY_JUMP_LABEL}
            <JumpKeyMark />
          </Button>
        </HStack>
      )}
      {band.kind === "favor" && (
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="sm"
          align="center"
          justify="between"
          wrap="wrap"
          className={styles["dispatch-band"]}
        >
          <Text
            element="p"
            size="secondary"
            tone="accent"
            weight="inherit"
            className={styles["dispatch-band-text"]}
          >
            {band.text}
          </Text>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["dispatch-band-jump"]}
            title={JUMP_CONDITION_NOTE}
            ariaDescription={JUMP_CONDITION_NOTE}
            onClick={band.onJump}
          >
            {FAVOR_JUMP_LABEL}
            <JumpKeyMark />
          </Button>
        </HStack>
      )}
    </>
  )
}

const INQUIRY_JUMP_LABEL = "選択肢へ"
const FAVOR_JUMP_LABEL = "お願いへ"
const JUMP_KEY = "↑"
const JUMP_CONDITION_NOTE = "入力欄が空のとき ↑ でも移れます"
const RESTART_LABEL = "新しく始める"
const RETURN_LABEL = "前のセッションへ戻る"

/** 戻る帯。口へのフォーカスは、`focus` が真の帯を描いたときに1回だけ移す。 */
function NewSessionReturnRow({
  band,
}: {
  readonly band: Extract<ComposerBand, { readonly kind: "new-session-return" }>
}): ReactElement {
  const returnId = useId()
  const { focus, onFocusTaken } = band
  useExternalSync(() => {
    if (focus) {
      document.getElementById(returnId)?.focus()
      onFocusTaken()
    }
  }, [focus, onFocusTaken, returnId])
  return (
    <HStack
      element="div"
      name={{ kind: "none" }}
      gap="sm"
      align="center"
      justify="between"
      wrap="wrap"
      className={styles["dispatch-band"]}
    >
      <Text
        element="p"
        size="secondary"
        tone="ink"
        weight="inherit"
        className={styles["dispatch-band-text"]}
      >
        <span role="status">{band.text}</span>
      </Text>
      <Button
        id={returnId}
        variant="secondary"
        size="label"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        className={styles["dispatch-band-jump"]}
        onClick={band.onReturn}
      >
        {RETURN_LABEL}
      </Button>
    </HStack>
  )
}

/** 口に添えるキーの印。見える字だけで、口の名前には入れない。 */
function JumpKeyMark(): ReactElement {
  return (
    <span className={styles["dispatch-band-key"]} aria-hidden="true">
      <Kbd keys={JUMP_KEY} />
    </span>
  )
}
