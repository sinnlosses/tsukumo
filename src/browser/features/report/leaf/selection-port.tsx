// レポートの本文で選んだ字のすぐ下に出す帯。「引いて聞く」と、選んだ字が1語のときの「読みにくい語」を並べる。
// 「引いて聞く」は、選んだ字を引用にして入力欄の頭に入れ、入力欄へフォーカスを送る。押した瞬間（mousedown）には選択を外さない。
// 「読みにくい語」は語を登録し、結果を帯の中の1行に出す。押しても帯は消さない。
// 登録済みの語なら、同じ位置に「読みにくい語から外す」を出して外す。
// 下書きの口が渡されていない描画（入力欄の無い画面）では帯を出さず、登録の口が渡されていなければ「読みにくい語」だけを出さない。

import { type ReactElement, type RefObject, use, useState } from "react"
import { createPortal } from "react-dom"

import type { UserPlainWordSpelling } from "../../../../shared/report/user-plain-word-spelling.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { Text, type TextTone } from "../../../components/ui/text/text.tsx"
import { useSelectionPoint } from "../hooks/use-selection-point.ts"
import { ReplyPortContext } from "../reply-port.ts"
import {
  UserWordPortContext,
  type UserWordRegistration,
  type UserWordUnregistration,
} from "../user-word-port.ts"
import styles from "./leaf.module.css"

type WordResult = UserWordRegistration | UserWordUnregistration

/**
 * 登録か外すの進み。結果は押した語に結び付け、いま選んでいる語と同じときだけ出す。
 * ボタンの `pointerup` で選択の点が同じ語のまま作り直されるので、点の同一性では結び付けない。
 */
type Registering =
  | { readonly kind: "idle" }
  | { readonly kind: "pending"; readonly word: UserPlainWordSpelling }
  | {
      readonly kind: "settled"
      readonly word: UserPlainWordSpelling
      readonly result: WordResult
    }

export function SelectionPort(props: {
  /** レポートの本文の根（`data-report-body`）。この中で選んだ字だけを拾う。 */
  readonly rootRef: RefObject<HTMLElement | null>
}): ReactElement | undefined {
  const slot = use(ReplyPortContext)
  const wordSlot = use(UserWordPortContext)
  const { point, dismiss } = useSelectionPoint(props.rootRef)
  const [registering, setRegistering] = useState<Registering>({ kind: "idle" })
  if (slot.kind === "none" || point.kind === "none") {
    return undefined
  }
  const { word } = point
  const registered =
    wordSlot.kind === "open" && word !== undefined && wordSlot.port.registered.has(word)
  const request = async (
    target: UserPlainWordSpelling,
    send: (target: UserPlainWordSpelling) => Promise<WordResult>,
  ): Promise<void> => {
    setRegistering({ kind: "pending", word: target })
    const result = await send(target)
    setRegistering({ kind: "settled", word: target, result })
  }
  return createPortal(
    <div
      className={styles["selection-port"]}
      style={{ top: point.top, left: point.right }}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      <div className={styles["selection-port-actions"]}>
        <Button
          variant="secondary"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["selection-port-button"]}
          onClick={() => {
            slot.port.prependDraft(point.quote)
            dismiss()
          }}
        >
          引いて聞く
        </Button>
        {wordSlot.kind === "open" && word !== undefined && (
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={registering.kind === "pending"}
            disclosure={{ kind: "none" }}
            className={styles["selection-port-button"]}
            onClick={() => {
              void request(word, registered ? wordSlot.port.unregister : wordSlot.port.register)
            }}
          >
            {registered ? "読みにくい語から外す" : "読みにくい語"}
          </Button>
        )}
      </div>
      {registering.kind === "settled" && registering.word === word && (
        <output className={styles["selection-port-result"]}>
          <Text
            element="span"
            size="label"
            tone={RESULT_TONE[registering.result.kind]}
            weight="normal"
            className=""
          >
            {resultText(registering.result)}
          </Text>
        </output>
      )}
    </div>,
    document.body,
  )
}

const RESULT_TONE = {
  registered: "ink-soft",
  duplicate: "ink-soft",
  unregistered: "ink-soft",
  absent: "ink-soft",
  refused: "state-ng",
} as const satisfies Record<WordResult["kind"], TextTone>

function resultText(result: WordResult): string {
  switch (result.kind) {
    case "registered":
      return "読みにくい語に登録した"
    case "duplicate":
      return "登録済みの語"
    case "unregistered":
      return "読みにくい語から外した"
    case "absent":
      return "登録されていない語"
    case "refused":
      return result.reason
    default:
      return result satisfies never
  }
}
