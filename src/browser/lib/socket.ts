// サーバの WebSocket（`/ws?t=<token>`）へつなぎ、届いたフレームを封筒だけ検証してから渡す。
// 経路とクエリは呼ぶ側から受け取り、ここは `ws:` / `wss:` とホストの組み立てだけを持つ。
//
// 接続が切れたら、間隔を指数的に伸ばしながら再接続する。読めないフレームは黙って捨てて次のフレームを待つ。
//
// 1本の接続の上は、すべて oRPC の手続き。
// 押し出しも、接続ごとに1回呼ぶ購読の手続き `frame.subscribe` の Event Iterator として届く。
// 購読が終わったら（投げても）接続を閉じて繋ぎ直す。
// つなぎ直した購読の最初の `hello` で状態を置き換えるので、途中の取りこぼしを気にしない。
//
// サーバは閉じを知らせずに黙りうる（止まった・眠った）ので、開いた接続ごとに `frame.ping` で生存確認を回し、
// 受信の無い確認が続いたら打ち切る。止まったサーバ相手の close イベントは閉じの手順の時間切れまで来ないので、打ち切りはそれを待たずに切れた扱いへ移る。
// 打ち切った接続で応答を待っている手続きも、打ち切りの時点で失敗にする（oRPC は close イベントでしか待ちを閉じない）。

import { type ClientContext, type ClientLink, createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/websocket"
import type { ContractRouterClient } from "@orpc/contract"

import type { frameContract } from "../../shared/contract/frame.ts"
import { parseServerFrame, type ServerFrame } from "../../shared/frame.ts"

const RECONNECT_INITIAL_DELAY_MS = 500
const RECONNECT_MAX_DELAY_MS = 8000
const LIVENESS_CHECK_INTERVAL_MS = 3000
/** 受信の無いまま過ぎた確認がこの回数に達していたら、次の確認で打ち切る。 */
const LIVENESS_SILENT_CHECK_LIMIT = 2

/** `refused` は、一度も開かずに閉じた接続を、サーバが照合で断ったと確かめたあと（繋ぎ直さない）。 */
export type ConnectionStatus = "connecting" | "open" | "closed" | "refused"

/** コマンドの手続きを送る口（oRPC の link）。 */
export type CommandLink = ClientLink<ClientContext>

export type SessionSocket = {
  /**
   * コマンドの手続きを送る口。繋ぎ直しても同じもので、その時点の接続へ送る。
   * 接続していない間は送らず、reject する。
   */
  readonly commandLink: CommandLink
  readonly close: () => void
}

type SessionSocketHandlers = {
  readonly onFrame: (frame: ServerFrame) => void
  readonly onStatusChange: (status: ConnectionStatus) => void
  /**
   * 一度も開かずに閉じた接続のあとに呼ぶ。サーバが照合で断ったか（true）。
   * ブラウザの WebSocket は握手の HTTP の状態を渡さないので、HTTP で照合だけを確かめる。確かめられなかったら false。
   */
  readonly confirmRefused: () => Promise<boolean>
}

type FrameClient = ContractRouterClient<{ readonly frame: typeof frameContract }>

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
   * `retire` で abort する打ち切りの合図。
   * oRPC へ `signal` として渡さない（打ち切ったあとの中断の送信が「WebSocket is not open」で投げ、手続きを閉じない）。
   */
  readonly retired: AbortSignal
}

/** 今のページのホストへ `socketPath`（クエリを含む相対パス）で繋ぎ、切れたら再接続し続ける。 */
export function connectSessionSocket(
  socketPath: string,
  handlers: SessionSocketHandlers,
): SessionSocket {
  let current: Connection | undefined = undefined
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
    const link = new RPCLink({ websocket: socket })
    const client: FrameClient = createORPCClient(link)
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
    current = { socket, link, retire, retired: retirement.signal }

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
    void receiveFrames(client, handlers.onFrame).finally(retire)
  }

  connect()

  return {
    commandLink: {
      call: (path, input, options) =>
        current !== undefined && current.socket.readyState === WebSocket.OPEN
          ? untilRetired(current.link.call(path, input, options), current.retired)
          : Promise.reject(new Error("サーバに繋がっていない")),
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

/**
 * 接続の上で `frame.subscribe` を購読し、読めたフレームを渡し続ける。
 * 購読が終わるか投げたら戻る（接続が切れた・サーバが購読を閉じた）。読めないフレームはその1つだけ捨てる。
 */
async function receiveFrames(
  client: FrameClient,
  onFrame: (frame: ServerFrame) => void,
): Promise<void> {
  try {
    for await (const value of await client.frame.subscribe()) {
      const frame = parseServerFrame(value)
      if (frame !== undefined) {
        onFrame(frame)
      }
    }
  } catch {
    // 切れたときの中断（`AbortError`）もここへ来る。繋ぎ直すのは呼び出し側。
  }
}
