// サーバから届く姿（`SessionState`）と、サーバへコマンドを送る口を持つ store。
// 部品は `useSession((session) => session.state.turn)` のように自分が読む値だけを購読する。
// サーバは 100ms ごとにフレームを押すので、姿ごと読むとターンが流れている間は毎秒10回描き直しになる。

import { createORPCClient, ORPCError } from "@orpc/client"
import { isPlainObject } from "remeda"
import { create } from "zustand"

import { type CommandRefusalReason, isCommandRefusalReason } from "../../shared/command.ts"
import { PROTOCOL_VERSION, type ServerFrame } from "../../shared/frame.ts"
import type { CommandClient, CommandDestination, ServerClient } from "../../shared/rpc.ts"
import { restartRefused } from "../../shared/session/conversation-moment.ts"
import { applySessionEvent } from "../../shared/session/session-fold.ts"
import type { SessionId } from "../../shared/session/session-id.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../shared/session/session-state.ts"
import { SESSION_SOCKET_PATH } from "../../shared/view-server/session-socket.ts"
import { invalidateAchievement } from "../domain/achievement-cache.ts"
import { applyRefresh } from "../domain/refresh.ts"
import { hasSessionToken, sessionTokenUrl } from "../domain/session-token-url.ts"
import { useMountEffect } from "../hooks/use-mount-effect.ts"
import { batchByAnimationFrame } from "../lib/frame-batch.ts"
import { connectSessionSocket, type ConnectionStatus, type SessionSocket } from "../lib/socket.ts"
import { nowEpochMilliseconds } from "../utils/clock.ts"
import {
  sendMigratingGearPreferences,
  withMigratingGearPreferences,
} from "./gear-preference-legacy.ts"
import { applyGearPreferences } from "./gear-preference-root.ts"
import { rpc } from "./rpc.ts"
import { takeInitialSlot, useSessionOverview } from "./session-overview.ts"
import { useTaskIntake } from "./task-intake.ts"

/**
 * コマンドを送る口。契約（`commandContract`）から導いた型付きの client で、`dispatch.session.prompt({ text, images })` のように手続きの名前を辿って呼ぶ。
 * 参照が変わらないので、これしか読まない部品は姿の変化で描き直されない。
 *
 * 送りっぱなしで、失敗しても投げない（戻り値の Promise は待たなくてよい）。
 * 断られたこと（契約の `REFUSED`）は画面に出さない（画面は同じ条件で先に操作子を塞いでいて、結果はイベントで戻ってくる）。
 * 入力欄から依頼を送る手続きだけは、届かなかった文面を入力欄に戻すため `dispatchAwaited` で結果を見る。
 */
export type SessionDispatch = CommandClient

/**
 * 手続きの結果を待つ呼び出しの結果。例外にせず `kind` で返す。
 * `invalid` は契約の `REFUSED`（理由つき）、`failed` は接続が切れた・繋がっていない・そのほかの失敗。
 */
export type CommandResult<T> =
  | { readonly kind: "ok"; readonly value: T }
  | { readonly kind: "invalid"; readonly reason: CommandRefusalReason }
  | { readonly kind: "failed" }

/** 結果を待つ呼び出しの client。コマンドに、セッションを加える・閉じる手続きと受付の手続きを足したもの。 */
type AwaitedClient = CommandClient & Pick<ServerClient, "sessionRegistry" | "taskIntake">

/**
 * 手続きの結果を待つ呼び出し専用の送り口。
 * `await dispatchAwaited((client) => client.session.switchSession({ sessionId }))` のように呼ぶ。
 * 投げず、断られたこと・切れたことも {@link CommandResult} で返す。
 */
type AwaitedDispatch = <T>(call: (client: AwaitedClient) => Promise<T>) => Promise<CommandResult<T>>

/** コマンドの送り先。`connectSessionSocket` の接続がそのまま満たす（閉じるのは store の関心ではない）。 */
type CommandSocket = Pick<SessionSocket, "commandLink" | "selectSlot">

/**
 * サーバの `hello` が名乗った版が、このページの {@link PROTOCOL_VERSION} と合っているか。
 * `mismatched` の間は `events` を畳まない（形の違う記録を読むと、部品が無いはずのフィールドを読んで壊れる）。
 * 次の `hello` で合えば `compatible` に戻る。
 */
type ProtocolAgreement = "compatible" | "mismatched"

/**
 * store の中身。接続の状態（`connection`）と版の一致（`protocol`）はブラウザだけが持つので、`SessionState` には入れず同じ store に相乗りさせる。
 */
type SessionStoreState = {
  readonly state: SessionState
  readonly connection: ConnectionStatus
  /** 接続が一度切れてから、まだ `open` に戻っていないか。初回の接続中は false。 */
  readonly linkLost: boolean
  readonly protocol: ProtocolAgreement
  /** `hello`（姿の丸ごとの入れ替え）を受けた回数。姿の差が新しく起きたことかを見分けるのに使う。 */
  readonly generation: number
  /** このタブが依頼・補足・答えを送った時刻。ほかのタブの送りでは変わらない。まだ送っていなければ無い。 */
  readonly lastSentAt?: number
  readonly dispatch: SessionDispatch
  readonly dispatchAwaited: AwaitedDispatch
  /** 会話の画面に描く件を選ぶ。替わるのはその件の `hello` が届いたとき（`showSlot`）。 */
  readonly selectSlot: (slot: SessionSlot) => void
  /** 届いたフレームを畳む。`refresh` は姿を動かさないので呼び出し側が手前で捌く。 */
  readonly receive: (frame: ServerFrame) => void
  /** フレームを手元の姿へ畳むだけで `set` しない。`commit` で1回に差し替える（隠れている間用）。 */
  readonly hold: (frame: ServerFrame) => void
  readonly commit: () => void
  readonly setConnection: (status: ConnectionStatus) => void
  /** いま繋がっている接続を持たせる（切れたら undefined）。`dispatch` の送り先。 */
  readonly attachSocket: (socket?: CommandSocket) => void
}

/** 送った時刻を残す手続き（`session` の下）。依頼・補足・聞くは `prompt`、答え・おすすめに任せるは `answer`。 */
const SENT_PROCEDURES = ["prompt", "answer"] satisfies (keyof CommandClient["session"])[]

export const useSession = create<SessionStoreState>()((set, get) => {
  // 繋ぎ直しで入れ替わるが、`dispatch` の参照は変えたくないので閉包に持つ。
  let socket: CommandSocket | undefined = undefined
  // 依頼・補足・答えを送った時刻を残す。立ち絵がうなずく契機で、記録からは導かない（ほかのタブの送りでは変えない）。
  // 宛先を明示した送りは、描いているキャラクターへの返事ではないので残さない。
  const onCommandSent = (path: readonly string[], destination: CommandDestination): void => {
    const [group, procedure] = path
    if (
      socket !== undefined &&
      destination.slot === undefined &&
      group === "session" &&
      SENT_PROCEDURES.some((name) => name === procedure)
    ) {
      set({ lastSentAt: nowEpochMilliseconds() })
    }
  }
  // 断られた・切れたときに投げる client。`dispatchAwaited` が結果に畳む。
  const awaitedClient: AwaitedClient = createORPCClient({
    call: (path, input, options) => {
      onCommandSent(path, options.context)
      return socket === undefined
        ? Promise.reject(new Error("サーバに繋がっていない"))
        : socket.commandLink.call(path, input, options)
    },
  })
  // 隠れている間に畳んだ姿。`set` するまでの手元の写しで、イベントの列は持たない。
  let held: HeldFold = { state: INITIAL_SESSION_STATE, protocol: "compatible", generation: 0 }
  let holding = false
  const holdFrame = (frame: ServerFrame): void => {
    const current = get()
    // `hello` は姿を丸ごと置き換えるので、それまでに畳んだ分は捨てて今の姿から数える。
    const base: HeldFold =
      frame.type === "hello" || !holding
        ? { state: current.state, protocol: current.protocol, generation: current.generation }
        : held
    held = foldFrame(base, frame)
    holding = true
  }
  const commitHeld = (): void => {
    const next = held
    const wasHolding = holding
    holding = false
    const current = get()
    if (
      !wasHolding ||
      (next.state === current.state &&
        next.generation === current.generation &&
        next.protocol === current.protocol)
    ) {
      return
    }
    set({ state: next.state, generation: next.generation, protocol: next.protocol })
    // 別のページで覚え直した値も、ここで `:root` に効かせる（歯車の部品が開いていなくても）。
    if (
      next.state.gearPreferences !== undefined &&
      next.state.gearPreferences !== current.state.gearPreferences
    ) {
      applyGearPreferences(withMigratingGearPreferences(next.state.gearPreferences))
    }
  }
  return {
    state: INITIAL_SESSION_STATE,
    connection: "connecting",
    linkLost: false,
    protocol: "compatible",
    generation: 0,
    // 送った手続きが断られた・接続が切れたときは黙って捨てる（`SessionDispatch`）。
    dispatch: createORPCClient({
      call: (path, input, options) => {
        onCommandSent(path, options.context)
        return (socket?.commandLink.call(path, input, options) ?? Promise.resolve(undefined)).catch(
          // 断られた・切れたときは黙って捨てる契約
          () => undefined,
        )
      },
    }),
    dispatchAwaited: async (call) => {
      try {
        return { kind: "ok", value: await call(awaitedClient) }
      } catch (error) {
        return resultOfFailure(error)
      }
    },
    selectSlot: (slot) => {
      socket?.selectSlot(slot)
    },
    receive: (frame) => {
      holdFrame(frame)
      commitHeld()
    },
    hold: holdFrame,
    commit: commitHeld,
    setConnection: (status) => {
      const current = get()
      const linkLost =
        status === "open" ? false : status === "closed" || status === "refused" || current.linkLost
      if (status !== current.connection || linkLost !== current.linkLost) {
        set({ connection: status, linkLost })
      }
    },
    attachSocket: (next) => {
      socket = next
    },
  }
})

/** 今のセッションの ID。確定前（`starting`）は無い。 */
export function currentSessionIdOf(store: { readonly state: SessionState }): SessionId | undefined {
  return store.state.session.kind === "starting" ? undefined : store.state.session.sessionId
}

/** ターンが進行中かどうか。 */
export function useTurnRunning(): boolean {
  return useSession((session) => session.state.turn.kind === "running")
}

/** 駆動を起こし直すコマンドを断る間かどうか（ターン進行中か、委譲先が動いている間）。 */
export function useRestartRefused(): boolean {
  return useSession((session) => restartRefused(session.state))
}

/** サーバと繋ぎ、届いたフレームを store へ流す。画面の根で1回だけ呼ぶ。 */
export function useSessionConnection(): void {
  useMountEffect(() => {
    const { hold, commit, receive, setConnection, attachSocket } = useSession.getState()
    const { putRestorations, putOverviews, showSlot } = useSessionOverview.getState()
    const { receive: receiveTaskIntake } = useTaskIntake.getState()
    if (!hasSessionToken(window.location.href)) {
      // トークンの無い URL はサーバが必ず断るので、繋がずに断られた扱いにする。
      setConnection("refused")
      return
    }
    const frames = batchByAnimationFrame({ hold, commit, receive })
    const socket = connectSessionSocket(
      sessionTokenUrl(SESSION_SOCKET_PATH, window.location.href),
      {
        // `refresh` は状態ではなくブラウザへの指示なので、畳み込みに入れず手前で捌く（開発中だけ届く）。
        onFrame: (frame) => {
          if (frame.type === "refresh") {
            applyRefresh(frame.target, {
              reloadPage: () => {
                window.location.reload()
              },
              stylesheetLinks: [
                ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
              ],
              now: nowEpochMilliseconds,
            })
            return
          }
          if (
            frame.type === "hello" ||
            (frame.type === "events" &&
              frame.events.some(({ event }) => event.kind === "diary-written"))
          ) {
            invalidateAchievement(rpc.achievement)
          }
          if (frame.type === "hello") {
            // 2回目からは送る欄が残っていないので何もしない。
            void sendMigratingGearPreferences(async (change) => {
              const result = await useSession
                .getState()
                .dispatchAwaited((client) => client.session.setGearPreference(change))
              return result.kind === "ok"
            })
          }
          frames.push(frame)
        },
        onRestorations: putRestorations,
        onOverviews: putOverviews,
        onTaskIntake: receiveTaskIntake,
        onSlotShown: showSlot,
        onStatusChange: setConnection,
        confirmRefused,
      },
    )
    const initialSlot = takeInitialSlot()
    if (initialSlot !== undefined) {
      socket.selectSlot(initialSlot)
    }
    attachSocket(socket)
    return () => {
      socket.close()
      frames.cancel()
      attachSocket(undefined)
    }
  })
}

/** 照合だけを確かめる（`/rpc` の読むだけの手続きが `FORBIDDEN` で返るか）。サーバが止まっているなど、確かめられなければ断られていない扱い。 */
async function confirmRefused(): Promise<boolean> {
  try {
    await rpc.repository.projectName.call()
    return false
  } catch (error) {
    return error instanceof ORPCError && error.code === "FORBIDDEN"
  }
}

/**
 * `hello` の姿の歯車の設定は、起こしたときに読んだ値のことがある（ほかのポートの tsukumo が `state.json` を書き換えても届かない）。
 * ページに焼かれた塊は開くたびに読むのでそれより新しく、`hello` では畳まずにページの値を保つ。
 * 開いたあとに届く `gear-preferences-changed` だけで入れ替える。
 */
function keepPageGearPreferences(next: SessionState, current: SessionState): SessionState {
  if (next.gearPreferences === current.gearPreferences) {
    return next
  }
  const { gearPreferences: _received, ...rest } = next
  return current.gearPreferences === undefined
    ? rest
    : { ...rest, gearPreferences: current.gearPreferences }
}

function resultOfFailure(error: unknown): CommandResult<never> {
  if (
    error instanceof ORPCError &&
    error.code === "REFUSED" &&
    isPlainObject(error.data) &&
    isCommandRefusalReason(error.data.reason)
  ) {
    return { kind: "invalid", reason: error.data.reason }
  }
  return { kind: "failed" }
}

/** `receive` が畳む対象の組。`set` する前の手元の写し。 */
type HeldFold = Pick<SessionStoreState, "state" | "protocol" | "generation">

/** 版の食い違い・`hello` の置き換え・`generation` の数え方をここに集め、`receive` と隠れている間の畳み込みで同じ結果にする。 */
function foldFrame(base: HeldFold, frame: ServerFrame): HeldFold {
  if (frame.type === "hello" && frame.protocolVersion !== PROTOCOL_VERSION) {
    return {
      state: INITIAL_SESSION_STATE,
      protocol: "mismatched",
      generation: base.generation + 1,
    }
  }
  if (frame.type === "hello" && base.protocol === "mismatched") {
    return {
      state: keepPageGearPreferences(frame.state, base.state),
      protocol: "compatible",
      generation: base.generation + 1,
    }
  }
  if (base.protocol === "mismatched") {
    return base
  }
  const folded = applyFrame(base.state, frame)
  return {
    state: frame.type === "hello" ? keepPageGearPreferences(folded, base.state) : folded,
    protocol: base.protocol,
    generation: frame.type === "hello" ? base.generation + 1 : base.generation,
  }
}

function applyFrame(state: SessionState, frame: ServerFrame): SessionState {
  if (frame.type === "hello") {
    return frame.state
  }
  if (frame.type === "events") {
    return frame.events.reduce(
      (next, stamped) => applySessionEvent(next, stamped.event, stamped.at),
      state,
    )
  }
  // "refresh" はここまで来ない（状態を動かさないので、`useSessionConnection` が手前で捌く）。
  return state
}
