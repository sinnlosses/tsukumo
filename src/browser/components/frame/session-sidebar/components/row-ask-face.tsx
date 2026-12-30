// 行の吹き出しに出す答え待ちの問いと答えるボタン、止まった理由。
// 答え待ちの `id` を `key` にして描き、別の答え待ちへ移ったら進み具合と知らせを捨てる。
// 描いている件の作業を続けられるよう、ポインタで押してもフォーカスを取らない。キーで押したときだけ、消えるボタンの次へフォーカスを送る。

import { type ReactElement, type ReactNode, type RefObject, useId, useRef, useState } from "react"

import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { Button } from "../../../ui/button/button.tsx"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import type { RowAsk, RowAskQuestion, RowAskStep } from "../domain/row-ask.ts"
import { type RowAnswer, useRowAnswer } from "../hooks/use-row-answer.ts"
import styles from "./row-ask-face.module.css"

type RowAskProps<Ask extends RowAsk> = {
  readonly slot: SessionSlot
  readonly ask: Ask
  /** 答えたボタンにあったフォーカスを、行へ戻す。 */
  readonly onReturnFocus: () => void
}

/** 止まった理由と、会話の画面を開くボタン。 */
export function RowFailure(props: {
  readonly reason: string
  readonly name: string
  readonly onOpen: () => void
}): ReactElement {
  return (
    <div className={styles["row-failure"]}>
      <span className={styles["failure-reason"]}>{props.reason}</span>
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        ariaLabel={`${props.name}を開く`}
        className={styles["answer-button"]}
        onClick={props.onOpen}
      >
        開く
      </Button>
    </div>
  )
}

/** 許可の要求と自動判定の拒否。 */
export function RowAllowOrDeny(
  props: RowAskProps<Extract<RowAsk, { readonly kind: "allow-or-deny" }>>,
): ReactElement {
  const { ask } = props
  const groupRef = useRef<HTMLDivElement>(null)
  const answer = useRowAnswer(props.slot, ask.id, () => {
    if (holdsFocus(groupRef)) {
      props.onReturnFocus()
    }
  })
  const [allow, deny] = ask.labels
  return (
    <AskGroup
      groupRef={groupRef}
      heading={
        <>
          {ask.heading}{" "}
          {ask.target !== "" && <code className={styles["ask-target"]}>{ask.target}</code>}
        </>
      }
    >
      {ask.reason !== "" && <div className={styles["ask-detail"]}>{ask.reason}</div>}
      <div className={styles["ask-actions"]}>
        <AnswerButton
          answer={answer}
          label={allow}
          onPress={() => {
            answer.send({ kind: "allow" })
          }}
        />
        <AnswerButton
          answer={answer}
          label={deny}
          onPress={() => {
            answer.send({ kind: "deny" })
          }}
        />
      </div>
      <AnswerNotice text={answer.notice} />
    </AskGroup>
  )
}

/**
 * 質問。行の中で答えられるなら1問ずつ選択肢を出し、最後の1問で全問ぶんを1回で送る。
 * `fold` は、同じ吹き出しにセリフがあって問いを畳める行だけが渡す。
 */
export function RowQuestion(
  props: RowAskProps<RowAskQuestion> & {
    readonly fold?: { readonly opened: boolean; readonly onToggle: () => void }
    readonly onOpenCard: () => void
  },
): ReactElement {
  const { ask, fold } = props
  const groupRef = useRef<HTMLDivElement>(null)
  const answer = useRowAnswer(props.slot, ask.id, () => {
    if (holdsFocus(groupRef)) {
      props.onReturnFocus()
    }
  })
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [focusesOptions, setFocusesOptions] = useState(false)
  const opened = fold?.opened ?? true
  const step = ask.steps[chosen.length]

  const moveTo = (next: readonly string[]): void => {
    setFocusesOptions(holdsFocus(groupRef))
    setChosen(next)
  }
  const choose = (label: string): void => {
    const next = [...chosen, label]
    if (next.length === ask.steps.length) {
      answer.send({ kind: "chosen", labels: next })
      return
    }
    moveTo(next)
  }

  return (
    <AskGroup
      groupRef={groupRef}
      heading={
        opened && (
          <>
            {ask.steps.length > 1 && (
              <span className={styles["ask-position"]}>
                {chosen.length + 1} / {ask.steps.length}
              </span>
            )}{" "}
            {step?.text}
          </>
        )
      }
    >
      {opened && ask.inline && step !== undefined && (
        <OptionList
          key={chosen.length}
          step={step}
          answer={answer}
          autoFocus={focusesOptions}
          onChoose={choose}
        />
      )}
      <AnswerNotice text={answer.notice} />
      <div className={styles["ask-foot"]}>
        <span className={styles["foot-start"]}>
          {fold !== undefined && (
            <Button
              variant="ghost"
              size="label"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "expander", expanded: opened }}
              className={styles["ask-toggle"]}
              onClick={fold.onToggle}
            >
              {opened ? "たたむ" : "質問を見る"}
            </Button>
          )}
          {opened && chosen.length > 0 && (
            <FootButton
              label="戻る"
              onPress={() => {
                moveTo(chosen.slice(0, -1))
              }}
            />
          )}
        </span>
        {opened && <FootButton label="開いて答える" onPress={props.onOpenCard} />}
      </div>
    </AskGroup>
  )
}

function AskGroup(props: {
  readonly groupRef: RefObject<HTMLDivElement | null>
  /** 畳んでいるあいだは `false`。 */
  readonly heading: ReactNode
  readonly children: ReactNode
}): ReactElement {
  const headingId = useId()
  return (
    <div
      ref={props.groupRef}
      role="group"
      aria-labelledby={headingId}
      className={styles["row-ask"]}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      <div id={headingId} className={styles["ask-heading"]}>
        {props.heading}
      </div>
      {props.children}
    </div>
  )
}

function OptionList(props: {
  readonly step: RowAskStep
  readonly answer: RowAnswer
  readonly autoFocus: boolean
  readonly onChoose: (label: string) => void
}): ReactElement {
  const { answer } = props
  return (
    <div className={styles["ask-options"]}>
      {props.step.options.map((option) => (
        <RowButton
          key={option.label}
          hover="self"
          className={styles["ask-option"]}
          autoFocus={props.autoFocus && option.number === 1}
          disabled={answer.disabled}
          title={answer.title}
          onClick={() => {
            props.onChoose(option.label)
          }}
        >
          <span className={styles["option-number"]} aria-hidden="true">
            {option.number}
          </span>
          <span className={styles["option-text"]}>{option.text}</span>
          {option.recommended && <span className={styles["option-badge"]}>おすすめ</span>}
        </RowButton>
      ))}
    </div>
  )
}

function AnswerButton(props: {
  readonly answer: RowAnswer
  readonly label: string
  readonly onPress: () => void
}): ReactElement {
  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={props.answer.disabled}
      disclosure={{ kind: "none" }}
      title={props.answer.title}
      className={styles["answer-button"]}
      onClick={props.onPress}
    >
      {props.label}
    </Button>
  )
}

function FootButton(props: { readonly label: string; readonly onPress: () => void }): ReactElement {
  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      className={styles["foot-button"]}
      onClick={props.onPress}
    >
      {props.label}
    </Button>
  )
}

/** 領域を先に置いておき、断られたときの字の差し込みを読み上げに伝える。 */
function AnswerNotice(props: { readonly text: string }): ReactElement {
  return (
    <div role="status" className={styles["ask-notice"]}>
      {props.text}
    </div>
  )
}

function holdsFocus(groupRef: RefObject<HTMLDivElement | null>): boolean {
  return groupRef.current?.contains(document.activeElement) ?? false
}
