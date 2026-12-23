// `<Composer>` の帯の状態。入力欄の外の状態を集めて帯を決め、帯の口が呼ぶものをつなぐ。

import { useSessionSwitch } from "../../../../../../features/session-switcher/use-session-switch.ts"
import { useInquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import {
  startNewSession,
  useNewSessionReturn,
  useNewSessionReturnBand,
} from "../../../../../../stores/new-session-return.ts"
import { useSession } from "../../../../../../stores/session.ts"
import {
  favorBandShown,
  favorWaiting,
  useFavorVisibility,
} from "../../../stores/favor-visibility.ts"
import { nextStepCardsShown, useNextStepCards } from "../../../stores/next-step-card-list.ts"
import { composerBand, type ComposerBand, type ComposerBandState } from "../domain/composer-band.ts"
import { useFavorJump } from "./use-favor-jump.ts"

type UseComposerBandArgs = {
  /** いまの下書きを送らなかったわけ。 */
  readonly held: Pick<ComposerBandState, "clearDropped" | "promptOverBy" | "sendDuringTurn">
  readonly inquiry: ComposerBandState["inquiry"]
  readonly phone: boolean
  /** 方向の制御文字を印に替えたキャラクターの名前。 */
  readonly characterName?: string
}

type ComposerBandModel = {
  readonly band: ComposerBand
  /** ↑ の移り先を決める入力欄の状態。 */
  readonly bandState: ComposerBandState
}

export function useComposerBand(args: UseComposerBandArgs): ComposerBandModel {
  const linkLost = useSession((session) => session.linkLost)
  const refused = useSession((session) => session.connection === "refused")
  const endedReason = useSession((session) => session.state.endedReason)
  const projectSettingsSkipped = useSession((session) => session.state.projectSettingsSkipped)
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)
  const jumpToFavor = useFavorJump()
  const favorShown = useFavorVisibility(favorBandShown)
  const favorIsWaiting = useFavorVisibility(favorWaiting)
  const nextStepsShown = useNextStepCards(nextStepCardsShown)
  const returnBand = useNewSessionReturnBand()
  const dismissReturnBand = useNewSessionReturn((state) => state.dismiss)
  const takeReturnBandFocus = useNewSessionReturn((state) => state.focusTaken)
  const sessionSwitch = useSessionSwitch([])

  const bandState: ComposerBandState = {
    ...args.held,
    linkLost,
    refused,
    pageHostname: window.location.hostname,
    endedReason,
    newSessionReturn:
      returnBand.kind === "shown"
        ? { exchangeCount: returnBand.exchangeCount, focus: returnBand.focus }
        : undefined,
    phone: args.phone,
    inquiry: args.inquiry,
    askerSubject: args.characterName === undefined ? "" : `${args.characterName}が`,
    favorShown,
    favorWaiting: favorIsWaiting,
    nextStepsShown,
    projectSettingsSkipped,
  }

  return {
    bandState,
    band: composerBand(bandState, {
      onRestart: () => {
        startNewSession({ focusBand: false })
      },
      onNewSessionReturn: () => {
        if (returnBand.kind === "shown") {
          sessionSwitch.switchSession(returnBand.from, dismissReturnBand)
        }
      },
      onNewSessionReturnFocused: takeReturnBandFocus,
      onInquiryJump: () => requestInquiryJump({ focus: true }),
      onFavorJump: jumpToFavor,
    }),
  }
}
