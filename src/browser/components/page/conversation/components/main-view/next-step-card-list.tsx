// 区画「次の一手」。最新のやり取りの最終レポートの後ろに、次の一手を初期画面と同じカードで並べる。
// 押すとカードの文を入力欄に足すだけで、送らない。下書きにその文が入っているあいだだけカードに印を付け、印の付いたカードを押しても足さない（状態は持たず、下書きから求める）。
// 数字キーは表示中のカードの位置で押す。区画の中は ← → でカードを移り、↓ と修飾キーなしの Esc で入力欄へ戻る。

import { useState, type KeyboardEvent, type ReactElement } from "react"

import { characterFaceInfo } from "../../../../../domain/character-face.ts"
import { codeSpanParts } from "../../../../../domain/code-span.ts"
import type { NextStep } from "../../../../../features/report/next-step.ts"
import { useEventListener } from "../../../../../hooks/use-event-listener.ts"
import { isOverlayOpen } from "../../../../../lib/open-overlay.ts"
import {
  returnFocusToComposerOnEscape,
  useComposerFocus,
} from "../../../../../stores/composer-focus.ts"
import { useSession } from "../../../../../stores/session.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { DisclosureMark } from "../../../../ui/disclosure/disclosure.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { useComposerDraft } from "../../stores/composer-draft.ts"
import {
  NEXT_STEP_CARD_BUTTON_SELECTOR,
  NEXT_STEP_CARDS_ID,
} from "../../stores/next-step-card-list.ts"
import { CandidateCard, type CandidateCardAction } from "./candidate-card.tsx"
import {
  draftHolds,
  nextStepCardsOf,
  shownNextStepCards,
  type NextStepCard,
} from "./domain/next-step-card.ts"
import { welcomeKeyOf } from "./domain/welcome-key.ts"
import styles from "./main-view.module.css"

const TITLE = "次の一手"
/** 格子の列を決める件数の上限（初期画面の `.cards` の `data-count`）。 */
const GRID_COUNT_LIMIT = 3

export function NextStepCards(props: { readonly steps: readonly NextStep[] }): ReactElement {
  const draftText = useComposerDraft((state) => state.draft.text)
  const appendDraft = useComposerDraft((state) => state.appendParagraphToDraft)
  const linkLost = useSession((session) => session.linkLost)
  const endedReason = useSession((session) => session.state.endedReason)
  const asking = useSession((session) => session.state.pending.length > 0)
  const character = useSession((session) => session.state.character)
  const face = characterFaceInfo(character)
  const [more, setMore] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const cards = nextStepCardsOf(props.steps)
  const { shown, hiddenCount } = shownNextStepCards(cards, { more, choosing })
  const pressable = pressableOf(linkLost, endedReason)

  const press = (card: NextStepCard): void => {
    if (card.kind === "alternative") {
      setChoosing(!choosing)
      return
    }
    if (draftHolds(draftText, card.draft)) {
      useComposerDraft.getState().surface?.focus()
      return
    }
    appendDraft(card.draft)
  }

  useEventListener(
    document,
    "keydown",
    (event) => {
      if (asking || isOverlayOpen()) {
        return
      }
      const key = welcomeKeyOf({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        isComposing: event.isComposing,
        target: event.target ?? undefined,
      })
      const card = key?.kind === "card" ? shown[key.index] : undefined
      if (card === undefined) {
        return
      }
      event.preventDefault()
      press(card)
    },
    { enabled: pressable.kind === "pressable" },
  )

  return (
    <section
      id={NEXT_STEP_CARDS_ID}
      aria-label={TITLE}
      className={styles["next-steps"]}
      onKeyDown={returnOnKey}
    >
      <div className={styles["next-steps-head"]}>
        <Heading level={3} tone="ink" weight="bold" className="">
          {TITLE}
        </Heading>
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["next-steps-note"]}
        >
          {draftText === ""
            ? "押すと入力欄に入る（送らない）"
            : "押すと入力欄の後ろに追加する（送らない）"}
        </Text>
        {hiddenCount > 0 && (
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "expander", expanded: more }}
            className={styles["next-steps-more"]}
            onClick={() => {
              setMore(!more)
            }}
          >
            <DisclosureMark open={more} />
            {`ほか ${String(hiddenCount)} 件`}
          </Button>
        )}
      </div>
      <ul
        className={styles["cards"]}
        data-count={Math.min(shown.length, GRID_COUNT_LIMIT)}
        onKeyDown={moveAmongCards}
      >
        {shown.map((card, index) => (
          <li key={card.key} className={styles["card-item"]}>
            <CandidateCard
              head={card.head}
              headFace="kind"
              top={index === 0}
              held={card.kind === "draft" && draftHolds(draftText, card.draft)}
              body={codeSpanParts(card.kind === "draft" ? card.label : optionNamesOf(card))}
              note={
                card.kind === "draft" && card.note !== "" ? codeSpanParts(card.note) : undefined
              }
              reason={
                card.kind === "draft" && card.reason !== undefined
                  ? { text: card.reason, faceUrl: face.url }
                  : undefined
              }
              numberKey={index + 1}
              action={{
                ...actionOf(card, choosing),
                ...(pressable.kind === "blocked" ? { blockedReason: pressable.reason } : {}),
                onPress: () => {
                  press(card)
                },
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

type Pressable =
  | { readonly kind: "pressable" }
  | { readonly kind: "blocked"; readonly reason: string }

/** 切断・終了のあいだは、カードを押せない形にする。 */
function pressableOf(linkLost: boolean, endedReason?: string): Pressable {
  if (linkLost) {
    return { kind: "blocked", reason: "サーバとつながっていません" }
  }
  if (endedReason !== undefined) {
    return { kind: "blocked", reason: "会話が終了しました" }
  }
  return { kind: "pressable" }
}

function actionOf(
  card: NextStepCard,
  choosing: boolean,
): Pick<CandidateCardAction, "label" | "ariaLabel" | "disclosure"> {
  if (card.kind === "alternative") {
    return {
      label: "案を選ぶ",
      ariaLabel: `${card.head}の案を選ぶ`,
      disclosure: { kind: "expander", expanded: choosing },
    }
  }
  return { label: "入力欄へ", ariaLabel: `${card.head} を入力欄へ`, disclosure: { kind: "none" } }
}

/** 別の案のカードの本文。押すと開く案の名前を並べる。 */
function optionNamesOf(card: Extract<NextStepCard, { readonly kind: "alternative" }>): string {
  return card.options.map((option) => option.head).join("・")
}

/** 区画の中の ↓ と修飾キーなしの Esc で入力欄へ戻る。 */
function returnOnKey(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "ArrowDown" && !hasModifier(event)) {
    event.preventDefault()
    useComposerFocus.getState().requestFocus()
    return
  }
  if (returnFocusToComposerOnEscape(event.nativeEvent)) {
    event.preventDefault()
    event.stopPropagation()
  }
}

/** ← → で隣のカードのボタンへフォーカスを移す（端では止まる）。 */
function moveAmongCards(event: KeyboardEvent<HTMLElement>): void {
  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
  if (step === 0 || hasModifier(event)) {
    return
  }
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(NEXT_STEP_CARD_BUTTON_SELECTOR),
  ]
  const index = buttons.findIndex((button) => button === event.target)
  if (index < 0) {
    return
  }
  event.preventDefault()
  buttons[Math.min(Math.max(index + step, 0), buttons.length - 1)]?.focus()
}

function hasModifier(event: KeyboardEvent<HTMLElement>): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
}
