// ブラウザの `WebSocket` の代役。開く・閉じ終えるをテストが決め、向こう側の応答は `receive` が決める。
// `close()` は閉じの手順を始めるだけで close イベントを出さない（止まったサーバへ繋いだブラウザと同じ）。

import { vi } from "vitest"

export class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readyState: number = FakeWebSocket.CONNECTING
  private readonly receive: (socket: FakeWebSocket, data: string) => void

  constructor(receive: (socket: FakeWebSocket, data: string) => void) {
    super()
    this.receive = receive
  }

  send(data: string): void {
    this.receive(this, data)
  }

  /** 向こう側から届いたことにする。 */
  deliver(data: string): void {
    this.dispatchEvent(new MessageEvent("message", { data }))
  }

  close(): void {
    if (this.readyState < FakeWebSocket.CLOSING) {
      this.readyState = FakeWebSocket.CLOSING
    }
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN
    this.dispatchEvent(new Event("open"))
  }

  finishClosing(): void {
    this.readyState = FakeWebSocket.CLOSED
    this.dispatchEvent(new Event("close"))
  }
}

/** `WebSocket` を代役に差し替え、作られた接続を作られた順に返す。戻すのは呼ぶ側の `vi.unstubAllGlobals()`。 */
export function stubWebSockets(
  receive: (socket: FakeWebSocket, data: string) => void,
): readonly FakeWebSocket[] {
  const created: FakeWebSocket[] = []
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor() {
        super(receive)
        created.push(this)
      }
    },
  )
  return created
}
