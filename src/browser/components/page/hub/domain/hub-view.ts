// ハブのページの表示 `{ view, room }` と遷移の表（ADR 0152 論点 2）。
// 入力の `port` は並び（snapshot の `rooms` の port）にある部屋だけを受ける。

export type HubViewKind = "grid" | "list" | "full"

/** `room` は選んだ部屋の port。格子のあいだも直前に選んだ部屋を持つ。 */
export type HubView = { readonly view: HubViewKind; readonly room: number }

export type HubViewInput =
  | { readonly kind: "open" | "jump" | "cell-open" | "row"; readonly port: number }
  | {
      readonly kind: "close" | "page-toggle" | "switch-grid" | "switch-list" | "expand" | "collapse"
    }

/**
 * 遷移の表を引いた次の表示。表で「—」の入力は `state` そのものを返す。
 * 選んでいる部屋をもう一度選ぶ入力（行・答え待ちへ移る）は同じ中身の新しい値を返し、部屋へ入り直させる。
 */
export function nextView(state: HubView, input: HubViewInput, ports: readonly number[]): HubView {
  const { view, room } = state
  switch (input.kind) {
    case "open":
      if (!ports.includes(input.port)) {
        return state
      }
      if (view === "grid") {
        return { view: "list", room: input.port }
      }
      return input.port === room ? { view: "grid", room } : { view, room: input.port }
    case "jump":
      return ports.includes(input.port)
        ? { view: view === "grid" ? "list" : view, room: input.port }
        : state
    case "cell-open":
      return ports.includes(input.port) && view === "grid"
        ? { view: "list", room: input.port }
        : state
    case "row":
      return ports.includes(input.port) && view !== "full"
        ? { view: "list", room: input.port }
        : state
    case "close":
    case "switch-grid":
      return view === "grid" ? state : { view: "grid", room }
    case "page-toggle":
      return view === "grid" ? { view: "list", room } : { view: "grid", room }
    case "switch-list":
      return view === "list" ? state : { view: "list", room }
    case "expand":
      return view === "list" ? { view: "full", room } : state
    case "collapse":
      return view === "full" ? { view: "list", room } : state
  }
}

/**
 * 覚えた・選んだ表示を今の並びに合わせる。
 * 並びに無い部屋・覚えた表示が無いときは格子と先頭の部屋、部屋が0件なら `no-room`。並びにあれば渡した値そのもの。
 */
export function settleView(view: HubView | "unset", ports: readonly number[]): HubView | "no-room" {
  const first = ports[0]
  if (first === undefined) {
    return "no-room"
  }
  return view !== "unset" && ports.includes(view.room) ? view : { view: "grid", room: first }
}
