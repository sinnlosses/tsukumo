// メインビュー本体。始め方の一覧か、記録にあるやり取りを古い順に続けた並びを出す。
//
// 並びは直近 `MAX_MAIN_VIEW_TURNS` 件で、やり取りの列の行と `[` `]` のキーで行き来する。
// 選んでいるやり取り（`activeTurnId`）は `useTurnSelection` から読む（キャラビューの吹き出しも同じ選択に従うため、領域のローカル状態にしない）。
// 進み具合のプログレスバー・声の帯・お伺いは、見ている場所によらず最新のやり取りのものを出す。
//
// レポートに書かれたパスを押せる部品にする一覧・依頼は `<RepositoryFileLinkProvider>` が配る。
// メインビューの中でしか描かないので、ここで1回だけ mount する。

import clsx from "clsx"
import { useRef, type KeyboardEvent, type ReactElement } from "react"

import { conversationMoment } from "../../../../../../shared/session/conversation-moment.ts"
import { DEFAULT_CHARACTER_NAME } from "../../../../../domain/portrait-appearance.ts"
import {
  CONVERSATION_PRINT_CSS,
  CONVERSATION_PRINT_STYLE_HREF,
} from "../../../../../features/report/conversation-print.ts"
import { printMark } from "../../../../../features/report/print-mark.ts"
import { RepositoryFileLinkProvider } from "../../../../../features/report/repository-link.tsx"
import { UserWordPortContext } from "../../../../../features/report/user-word-port.ts"
import { useCloseOnPhoneWidthChange } from "../../../../../hooks/use-close-on-phone-width-change.ts"
import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { mainViewTurnsOf } from "../../../../../stores/main-view-turn.ts"
import { useReadingSection } from "../../../../../stores/reading-section.ts"
import { useSession } from "../../../../../stores/session.ts"
import { useTurnSelection } from "../../../../../stores/turn-selection.ts"
import { useShownSession } from "../../hooks/use-shown-session.ts"
import { useAwaySeam } from "../../stores/away-seam.ts"
import {
  beforeOf,
  type MainViewContent,
  useMainViewContent,
} from "../../stores/main-view-content.ts"
import { openedTurnIdsOf, useOpenedTurns } from "../../stores/opened-turn.ts"
import { travelToTurn } from "../../stores/turn-travel.ts"
import { useWorkStripSteps } from "../../stores/work-strip-step-list.ts"
import { Inquiry } from "../inquiry/inquiry.tsx"
import { VoiceBandPortal } from "../voice-band/voice-band.tsx"
import { WorkStrip } from "../work-strip/work-strip.tsx"
import { ContentFrame } from "./content-frame.tsx"
import { paperStageOf } from "./domain/position-move.ts"
import { type TurnSpan, turnSpans } from "./domain/turn-span.ts"
import { headingStepOf, neighborTurnId, turnStepOf } from "./domain/turn-step-key.ts"
import { turnStreamOf } from "./domain/turn-stream.ts"
import { usePaperBeforePrint } from "./hooks/use-paper-before-print.ts"
import { usePaperPosition } from "./hooks/use-paper-position.ts"
import { useFoldedTurnIds } from "./hooks/use-turn-fold.ts"
import { useUserWordPort } from "./hooks/use-user-word-port.ts"
import { useVoiceSlot } from "./hooks/use-voice-slot.ts"
import styles from "./main-view.module.css"
import { VoiceSlotRow } from "./stream-card.tsx"
import { StreamFloat } from "./stream-float.tsx"
import type { TurnPlace } from "./turn-card-body.tsx"
import { TurnCardHead } from "./turn-card-head.tsx"
import { TurnStreamRow } from "./turn-stream-row.tsx"
import { Welcome } from "./welcome.tsx"

/** 画面に出す中身。`fresh` は、最新のやり取りが働くあいだの中身から入れ替えたばかりのレポートか。 */
type ShownView =
  | { readonly kind: "waiting" }
  | { readonly kind: "welcome" }
  | { readonly kind: "work" | "report"; readonly fresh: boolean }

const PAST = { kind: "past", followed: false } as const satisfies TurnPlace
const PAST_FOLLOWED = { kind: "past", followed: true } as const satisfies TurnPlace

const UNKNOWN_SPAN = { kind: "unknown" } as const satisfies TurnSpan

const PRINT_ABSENT_TEXT =
  "印刷できる最終レポートがない。最終レポートのあるやり取りを選んでから印刷する"

export function MainView(): ReactElement {
  const { activeTurnId, newestTurnId } = useTurnSelection()
  const turns = useShownSession(mainViewTurnsOf)
  const held = useMainViewContent((state) => state.content)
  const releaseBefore = useMainViewContent((state) => state.releaseBefore)
  const leaving = beforeOf(held) !== undefined
  const content = drawnContentOf(held)
  const records = useShownSession((state) => state.records)
  const generation = useSession((session) => session.generation)
  const moment = useShownSession(conversationMoment)
  const openedIds = useOpenedTurns((state) => openedTurnIdsOf(state, generation))
  const phoneWidth = usePhoneWidth()
  // 「手順」の面は狭い画面で外れても開閉が store に残るので、境をまたいでも外れないここで閉じる。
  useCloseOnPhoneWidthChange(
    useWorkStripSteps((state) => state.opened.kind !== "closed"),
    useWorkStripSteps((state) => state.close),
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const carriedFocusRef = useRef(false)
  usePaperBeforePrint(rootRef)

  // 別のやり取りを選んだら線を外す（見ているやり取りが、線を出したやり取りと違うあいだ）。
  const awayTurnId = useAwaySeam((state) => state.away?.turnId)
  const dismissAwaySeam = useAwaySeam((state) => state.dismiss)
  useExternalSync(() => {
    if (awayTurnId !== undefined && activeTurnId !== undefined && activeTurnId !== awayTurnId) {
      dismissAwaySeam()
    }
  }, [awayTurnId, activeTurnId, dismissAwaySeam])

  const viewingPast = activeTurnId !== undefined && activeTurnId !== newestTurnId
  const view: ShownView = generation === 0 ? { kind: "waiting" } : shownView(content, viewingPast)
  const working = view.kind === "work"
  const foldedIds = useFoldedTurnIds(generation, turns)
  const items =
    view.kind === "work" || view.kind === "report" ? turnStreamOf(turns, openedIds, foldedIds) : []
  const newest = items.at(-1)?.turn
  const spans = turnSpans(records)
  const { tail, readingPast, toggleTurn } = usePaperPosition(
    rootRef,
    { stage: paperStageOf({ leaving, moment }), items },
    records.length,
    releaseBefore,
  )

  const moveHeading = useReadingSection((state) => state.move)
  const voice = useVoiceSlot()
  const newestPlace: TurnPlace = {
    kind: "newest",
    followed: !viewingPast,
    freshReport: view.kind === "report" && view.fresh,
    voice,
    working,
  }
  const speakerName =
    useSession((session) => session.state.character?.name) ?? DEFAULT_CHARACTER_NAME
  const userWordPort = useUserWordPort()

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    const keyEvent = {
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      isComposing: event.nativeEvent.isComposing,
      target: event.target,
    }
    if (newest === undefined || activeTurnId === undefined) {
      return
    }
    const headingStep = headingStepOf(keyEvent)
    if (headingStep !== undefined) {
      event.preventDefault()
      moveHeading(headingStep)
      return
    }
    const step = turnStepOf(keyEvent)
    if (step === undefined) {
      return
    }
    event.preventDefault()
    const target = neighborTurnId(
      turns.map((turn) => turn.id),
      activeTurnId,
      step,
    )
    if (target !== undefined) {
      travelToTurn(target, { folded: "keep", focus: "turn" })
    }
  }

  return (
    <RepositoryFileLinkProvider>
      {/* `data-main-view`: フォーカスがメインビューの中にあるかを他の部品から探す印。
          印の名前は `MAIN_VIEW_ATTRIBUTE` と揃える（JSX の属性名に定数を書けないので直に置く）。 */}
      <div
        className={styles["main-turns"]}
        ref={rootRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-main-view=""
      >
        <span className={styles["main-turns-focus-band"]} aria-hidden="true" />
        <style href={CONVERSATION_PRINT_STYLE_HREF} precedence={CONVERSATION_PRINT_STYLE_HREF}>
          {CONVERSATION_PRINT_CSS}
        </style>
        <p hidden {...printMark.absent}>
          {PRINT_ABSENT_TEXT}
        </p>
        {/* 中身の種類が替わったときだけ作り直し、そのときだけ現れる動きが1回掛かる。
            働くあいだの中身からレポートへの入れ替えは同じ器のまま描き替える。作り直すと、描き終えた本文・図・表を閉じた瞬間に全部描き直す。 */}
        <ContentFrame
          key={contentFrameKey(view.kind)}
          kind={view.kind}
          rootRef={rootRef}
          carriedFocusRef={carriedFocusRef}
        >
          {view.kind === "welcome" && (
            <>
              <div className={styles["welcome-scene"]}>
                <Welcome />
              </div>
              <VoiceBandPortal>
                {(seat) => <VoiceSlotRow voice={voice} speakerName={speakerName} seat={seat} />}
              </VoiceBandPortal>
              {!phoneWidth && <Inquiry actions="inline" />}
            </>
          )}
          {newest !== undefined && (
            <article className={styles["turn-card"]}>
              {/* 狭い画面のプログレスバーは画面の頭が持つ（2つ置くと、開閉の store と id を取り合う）。 */}
              {!phoneWidth && (
                <TurnCardHead>
                  <WorkStrip stepsOpener="popover" />
                </TurnCardHead>
              )}
              <div
                className={clsx(
                  styles["turn-stream"],
                  working && newest.drafts.length === 0 && styles["is-near-composer"],
                )}
              >
                <UserWordPortContext value={{ kind: "open", port: userWordPort }}>
                  {items.map((item) => (
                    <TurnStreamRow
                      key={item.turn.id}
                      item={item}
                      place={
                        item.turn.id === newest.id
                          ? newestPlace
                          : item.turn.id === activeTurnId
                            ? PAST_FOLLOWED
                            : PAST
                      }
                      span={spans.get(item.turn.id) ?? UNKNOWN_SPAN}
                      onToggle={toggleTurn}
                    />
                  ))}
                </UserWordPortContext>
              </div>
              {voice.kind === "voice" && (
                <VoiceBandPortal>
                  {(seat) => <VoiceSlotRow voice={voice} speakerName={speakerName} seat={seat} />}
                </VoiceBandPortal>
              )}
              <div className={styles["turn-card-inquiry"]}>
                {!phoneWidth && <Inquiry actions="inline" staysOnArrival={readingPast} />}
              </div>
            </article>
          )}
        </ContentFrame>
        <StreamFloat tail={tail} />
      </div>
    </RepositoryFileLinkProvider>
  )
}

/** 閉じる直前の姿を描いているあいだは、まだ働くあいだの中身。 */
function drawnContentOf(content: MainViewContent): MainViewContent {
  return content.kind === "report" && content.before !== undefined
    ? { kind: "work", exchange: content.exchange }
    : content
}

function shownView(content: MainViewContent, viewingPast: boolean): ShownView {
  switch (content.kind) {
    case "welcome":
      return viewingPast ? { kind: "report", fresh: false } : content
    case "work":
      return { kind: "work", fresh: false }
    case "report":
      return { kind: "report", fresh: content.arrived }
  }
}

/** 中身の器を作り直す単位。働くあいだの中身とレポートは同じ器。 */
function contentFrameKey(kind: ShownView["kind"]): string {
  return kind === "work" || kind === "report" ? "turn" : kind
}
