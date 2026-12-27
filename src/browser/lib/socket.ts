// サーバの WebSocket（`/ws?t=<token>`）へつなぎ、届いたフレームを封筒だけ検証してから渡す。
// 経路とクエリは呼ぶ側から受け取り、ここは `ws:` / `wss:` とホストの組み立てだけを持つ。
//
// 接続が切れたら、間隔を指数的に伸ばしながら再接続する。読めないフレームは黙って捨てて次のフレームを待つ。
//
// 1本の接続の上は、すべて oRPC の手続き。
// 押し出しは購読の Event Iterator として届く。接続ごとに1回呼ぶ全セッションの概況（`frame.overviews`）と受付の状態（`taskIntake.watch`）、番号の指す1件のフレーム（`frame.subscribe`）。
// 受付の購読は、終わっても投げても接続を打ち切らない（受付を知らない版のサーバがある）。
// 購読する番号は概況の並びと選んだ番号から決め、変わるたびに古い購読を中断して新しい番号で購読し直す（接続は閉じない）。
// 中断していない購読が終わったら（投げても）接続を閉じて繋ぎ直す。
// 購読し直しも繋ぎ直しも最初の `hello` で状態を置き換えるので、途中の取りこぼしを気にしない。
//
// サーバは閉じを知らせずに黙りうる（止まった・眠った）ので、開いた接続ごとに `frame.ping` で生存確認を回し、
// 受信の無い確認が続いたら打ち切る。止まったサーバ相手の close イベントは閉じの手順の時間切れまで来ないので、打ち切りはそれを待たずに切れた扱いへ移る。
// 打ち切った接続で応答を待っている手続きも、打ち切りの時点で失敗にする（oRPC は close イベントでしか待ちを閉じない）。

import { type ClientLink, createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/websocket"
import type { ContractRouterClient } from "@orpc/contract"

import type { frameContract } from "../../shared/contract/frame.ts"
import type { taskIntakeContract } from "../../shared/contract/task-intake.ts"
import { parseServerFrame, type ServerFrame } from "../../shared/frame.ts"
import type { CommandDestination } from "../../shared/rpc.ts"
import {
  foldSessionOverviews,
  parseSessionOverviewChange,
  type SessionOverview,
  type SessionOverviewChange,
} from "../../shared/session/session-overview.ts"
import { isRestoring, type SessionRestoration } from "../../shared/session/session-restoration.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"
import type { TaskIntakeState } from "../../shared/task-intake/task-intake.ts"
import { slotHeaders } from "../../shared/view-server/session-socket.ts"

const RECONNECT_INITIAL_DELAY_MS = 500
const RECONNECT_MAX_DELAY_MS = 8000
const LIVENESS_CHECK_INTERVAL_MS = 3000
/** 受信の無いまま過ぎた確認がこの回数に達していたら、次の確認で打ち切る。 */
const LIVENESS_SILENT_CHECK_LIMIT = 2

/** `refused` は、一度も開かずに閉じた接続を、サーバが照合で断ったと確かめたあと（繋ぎ直さない）。 */
export type ConnectionStatus = "connecting" | "open" | "closed" | "refused"

/** コマンドの手続きを送る口（oRPC の link）。 */
export type CommandLink = ClientLink<CommandDestination>

export type SessionSocket = {
  /**
   * コマンドの手続きを送る口。繋ぎ直しても同じもので、その時点の接続へ送る。
   * 接続していない間は送らず、reject する。
   * 宛先を省けば、最後に `hello` を渡した番号へ送る（付け替えの途中に、まだ描いていない件へ送らない）。
   */
  readonly commandLink: CommandLink
  /** 購読する件を選ぶ。並びに無い番号なら先頭の件になる。繋がっていなければ、次に繋いだときに効く。 */
  readonly selectSlot: (slot: SessionSlot) => void
  readonly close: () => void
}

type SessionSocketHandlers = {
  readonly onFrame: (frame: ServerFrame) => void
  /** 保存から戻す件が届くたびに、同じ変化の `onOverviews` より先に呼ぶ（描いている件が閉じたのか、戻す途中なのかを、これで見分ける）。 */
  readonly onRestorations: (restorations: readonly SessionRestoration[]) => void
  /** 全セッションの概況が変わるたびに、並びの順の全件で呼ぶ。 */
  readonly onOverviews: (overviews: readonly SessionOverview[]) => void
  /** 受付の状態の全体が届くたびに呼ぶ。 */
  readonly onTaskIntake: (state: TaskIntakeState) => void
  /** 番号の指す件の `hello` を `onFrame` へ渡す直前に呼ぶ。 */
  readonly onSlotShown: (slot: SessionSlot) => void
  readonly onStatusChange: (status: ConnectionStatus) => void
  /**
   * 一度も開かずに閉じた接続のあとに呼ぶ。サーバが照合で断ったか（true）。
   * ブラウザの WebSocket は握手の HTTP の状態を渡さないので、HTTP で照合だけを確かめる。確かめられなかったら false。
   */
  readonly confirmRefused: () => Promise<boolean>
}

type SubscriptionClient = ContractRouterClient<
  { readonly frame: typeof frameContract; readonly taskIntake: typeof taskIntakeContract },
  CommandDestination
>

/** 番号の指す1件の購読。`aborter` は付け替えるときだけ鳴らす。 */
type SlotSubscription = { readonly slot: SessionSlot; readonly aborter: AbortController }

/**
 * 1本の接続。
 * `retire` は close イベント・購読の終わり・生存確認の打ち切り・`SessionSocket.close` のどれから呼ばれても最初の1回だけ効く。
 * 打ち切った接続の close イベントが繋ぎ直したあとに届いても、新しい接続を切れた扱いに戻さない。
 */
type Connection = {
  readonly socket: WebSocket
  readonly link: CommandLink
  readonly retire: () => void
  /**
   * `retire` で abort する打ち切りの合図。以後に届いた値は捨てる。
   * oRPC へ `signal` として渡さない（打ち切ったあとの中断の送信が「WebSocket is not open」で投げ、手続きを閉じない）。
   */
  readonly retired: AbortSignal
  /** 選んだ番号と並びから購読する番号を決め直し、今の購読と違えば付け替える。 */
  readonly followSelection: () => void
}

/** 今のページのホストへ `socketPath`（クエリを含む相対パス）で繋ぎ、切れたら再接続し続ける。 */
export function connectSessionSocket(
  socketPath: string,
  handlers: SessionSocketHandlers,
): SessionSocket {
  let current: Connection | undefined = undefined
  // 繋ぎ直しても同じ件を購読するために、選んだ番号と、最後に `hello` を渡した番号は接続の外に持つ。
  let selectedSlot: SessionSlot | undefined = undefined
  let shownSlot: SessionSlot | undefined = undefined
  let closed = false
  let reconnectDelayMs = RECONNECT_INITIAL_DELAY_MS
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined = undefined

  const scheduleReconnect = (): void => {
    reconnectTimer = setTimeout(connect, reconnectDelayMs)
    reconnectDelayMs = Math.min(reconnectDelayMs * 2, RECONNECT_MAX_DELAY_MS)
  }

  /** 一度も開かずに閉じた接続のあと。断られたと確かめたら繋ぎ直さず、そうでなければ繋ぎ直す。 */
  const settleUnopened = async (): Promise<void> => {
    const refused = await handlers.confirmRefused()
    if (closed) {
      return
    }
    if (refused) {
      handlers.onStatusChange("refused")
      return
    }
    scheduleReconnect()
  }

  const connect = (): void => {
    handlers.onStatusChange("connecting")
    const socket = new WebSocket(socketUrl(socketPath))
    let subscription: SlotSubscription | undefined = undefined
    // 最初の全件が届くまでは無い。
    let overviews: readonly SessionOverview[] | undefined = undefined
    let restorations: readonly SessionRestoration[] = []
    const link = new RPCLink<CommandDestination>({
      websocket: socket,
      headers: ({ context }) => slotHeaders(context.slot ?? shownSlot ?? subscription?.slot),
    })
    const client: SubscriptionClient = createORPCClient(link)
    let silentChecks = 0
    let opened = false
    let livenessTimer: ReturnType<typeof setInterval> | undefined = undefined
    const retirement = new AbortController()

    const retire = (): void => {
      if (retirement.signal.aborted) {
        return
      }
      retirement.abort()
      clearInterval(livenessTimer)
      socket.close()
      handlers.onStatusChange("closed")
      if (closed) {
        return
      }
      if (!opened) {
        void settleUnopened()
        return
      }
      scheduleReconnect()
    }

    const subscribe = (aborter: AbortController, slot?: SessionSlot): void => {
      const onFrame = (frame: ServerFrame): void => {
        if (aborter.signal.aborted || retirement.signal.aborted) {
          return
        }
        if (frame.type === "hello" && slot !== undefined) {
          shownSlot = slot
          handlers.onSlotShown(slot)
        }
        handlers.onFrame(frame)
      }
      void receiveFrames(client, { slot, signal: aborter.signal, onFrame }).finally(() => {
        if (!aborter.signal.aborted) {
          retire()
        }
      })
    }

    const followSelection = (): void => {
      // 開いていない接続で中断の合図を鳴らすと、oRPC の中断の送信が投げる。繋ぎ直した接続が選んだ番号を購読する。
      if (overviews === undefined || socket.readyState !== WebSocket.OPEN) {
        return
      }
      // 先頭の件へ替えると、戻し終えたあとも選んでいた件へ帰れない。
      if (selectedSlot !== undefined && isRestoring(restorations, selectedSlot)) {
        return
      }
      selectedSlot = subscribedSlotOf(
        overviews.map(({ slot }) => slot),
        selectedSlot,
      )
      if (subscription?.slot === selectedSlot) {
        return
      }
      subscription?.aborter.abort()
      subscription =
        selectedSlot === undefined
          ? undefined
          : { slot: selectedSlot, aborter: new AbortController() }
      if (subscription !== undefined) {
        subscribe(subscription.aborter, subscription.slot)
      }
    }

    const onOverviewChange = (change: SessionOverviewChange): void => {
      if (retirement.signal.aborted) {
        return
      }
      if (change.kind === "selected") {
        selectedSlot = change.slot
      } else {
        if (change.kind === "all") {
          restorations = change.restorations
          handlers.onRestorations(restorations)
        }
        overviews = foldSessionOverviews(overviews ?? [], change)
        handlers.onOverviews(overviews)
      }
      followSelection()
    }

    const followOverviews = async (): Promise<void> => {
      if (await receiveOverviews(client, onOverviewChange)) {
        retire()
        return
      }
      // 概況を知らない版のサーバでも、`hello` の版の食い違いだけは画面に出す。
      subscribe(new AbortController())
    }
    current = { socket, link, retire, retired: retirement.signal, followSelection }

    socket.addEventListener("open", () => {
      opened = true
      reconnectDelayMs = RECONNECT_INITIAL_DELAY_MS
      handlers.onStatusChange("open")
      livenessTimer = setInterval(() => {
        if (silentChecks >= LIVENESS_SILENT_CHECK_LIMIT) {
          retire()
          return
        }
        silentChecks += 1
        void client.frame.ping().catch(() => {
          // 返らなかったことは、受信の無い確認の回数がもう数えている
        })
      }, LIVENESS_CHECK_INTERVAL_MS)
    })
    socket.addEventListener("message", () => {
      silentChecks = 0
    })
    socket.addEventListener("close", retire)

    // 購読の要求は開くまで `RPCLink` が待ってから送る。
    void followOverviews()
    void receiveTaskIntake(client, (state) => {
      if (!retirement.signal.aborted) {
        handlers.onTaskIntake(state)
      }
    })
  }

  connect()

  return {
    commandLink: {
      call: (path, input, options) =>
        current !== undefined && current.socket.readyState === WebSocket.OPEN
          ? untilRetired(current.link.call(path, input, options), current.retired)
          : Promise.reject(new Error("サーバに繋がっていない")),
    },
    selectSlot: (slot) => {
      selectedSlot = slot
      current?.followSelection()
    },
    close: () => {
      closed = true
      if (reconnectTimer !== undefined) {
        clearTimeout(reconnectTimer)
      }
      current?.retire()
    },
  }
}

/**
 * `call` の結果をそのまま返し、先に接続を打ち切ったらその時点で reject する。
 * 接続は繋ぎ直すまで続くので、合図の聞き手は `call` が決着したら外す。
 */
function untilRetired<T>(call: Promise<T>, retired: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onRetired = (): void => {
      reject(new Error("サーバとの接続を打ち切った"))
    }
    retired.addEventListener("abort", onRetired, { once: true })
    void call.then(resolve, reject).finally(() => {
      retired.removeEventListener("abort", onRetired)
    })
  })
}

function socketUrl(path: string): string {
  const here = new URL(window.location.href)
  const protocol = here.protocol === "https:" ? "wss:" : "ws:"
  return `${protocol}//${here.host}${path}`
}

/** 購読する番号。選んだ番号が並びに残っていればそれ、無ければ先頭。0件なら無し。 */
function subscribedSlotOf(
  slots: readonly SessionSlot[],
  selected?: SessionSlot,
): SessionSlot | undefined {
  return selected !== undefined && slots.includes(selected) ? selected : slots[0]
}

/**
 * 接続の上で `frame.subscribe` を購読し、読めたフレームを渡し続ける。
 * 購読が終わるか投げたら戻る（中断した・接続が切れた・サーバが購読を閉じた）。読めないフレームはその1つだけ捨てる。
 */
async function receiveFrames(
  client: SubscriptionClient,
  subscription: {
    readonly slot?: SessionSlot
    readonly signal: AbortSignal
    readonly onFrame: (frame: ServerFrame) => void
  },
): Promise<void> {
  const { slot, signal, onFrame } = subscription
  try {
    const input = slot === undefined ? undefined : { slot }
    for await (const value of await client.frame.subscribe(input, { signal })) {
      const frame = parseServerFrame(value)
      if (frame !== undefined) {
        onFrame(frame)
      }
    }
  } catch {
    // 切れたときの中断（`AbortError`）もここへ来る。繋ぎ直すのは呼び出し側。
  }
}

/** 接続の上で `taskIntake.watch` を購読し、状態を渡し続ける。購読が終わるか投げたら戻る。 */
async function receiveTaskIntake(
  client: SubscriptionClient,
  onState: (state: TaskIntakeState) => void,
): Promise<void> {
  try {
    for await (const state of await client.taskIntake.watch()) {
      onState(state)
    }
  } catch {
    // 切れた・手続きを知らない版のサーバ。
  }
}

/**
 * 接続の上で `frame.overviews` を購読し、変化を渡し続ける。購読が終わるか投げたら戻る。
 * 最初の値を読めないまま終わったら false（概況を知らない版か、形の違う版のサーバ）。
 */
async function receiveOverviews(
  client: SubscriptionClient,
  onChange: (change: SessionOverviewChange) => void,
): Promise<boolean> {
  let received = false
  try {
    for await (const value of await client.frame.overviews()) {
      const change = parseSessionOverviewChange(value)
      if (change === undefined) {
        break
      }
      received = true
      onChange(change)
    }
  } catch {
    // 切れたときの中断（`AbortError`）もここへ来る。繋ぎ直すのは呼び出し側。
  }
  return received
}
