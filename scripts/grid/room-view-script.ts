// 格子のページの script に差す、表示の状態（`{ view, room }`）の遷移と sessionStorage への写しの断片。
// DOM に触れない。入力は `{ kind, port? }` で、`port` は並び（`ports`）にある部屋の port。

/** sessionStorage に表示と選んだ部屋を写す鍵。 */
const VIEW_STORAGE_KEY = "tsukumo-grid-view"

/**
 * `nextView(state, input, ports)` は遷移の表を引いて次の状態を返す（変わらなければ同じ値）。
 * `readSavedView(ports)` は写した状態を、並びにある port のときだけ戻し、ほかは格子と先頭の部屋にする。
 * `saveView(state)` は `{ view, port }` を写す。ストレージが使えなくても投げない。
 */
export function roomViewScript(): string {
  return `  const viewStorageKey = ${JSON.stringify(VIEW_STORAGE_KEY)};
  const viewNames = ["grid", "list", "full"];
  function nextView(state, input, ports) {
    const { view, room } = state;
    const port = input.port;
    const known = port !== undefined && ports.includes(port);
    switch (input.kind) {
      case "open":
        if (!known) return state;
        if (view === "grid") return { view: "list", room: port };
        if (port === room) return { view: "grid", room };
        return { view, room: port };
      case "close":
        return view === "grid" ? state : { view: "grid", room };
      case "page-toggle":
        return view === "grid" ? { view: "list", room } : { view: "grid", room };
      case "pad":
        if (!known) return state;
        return { view: view === "full" ? "full" : "list", room: port };
      case "cell-open":
        return known && view === "grid" ? { view: "list", room: port } : state;
      case "row":
        return known && view === "list" ? { view: "list", room: port } : state;
      case "switch-grid":
        return view === "grid" ? state : { view: "grid", room };
      case "switch-list":
        return view === "list" ? state : { view: "list", room };
      case "expand":
        return view === "list" ? { view: "full", room } : state;
      case "collapse":
        return view === "full" ? { view: "list", room } : state;
      default:
        return state;
    }
  }
  function readSavedView(ports) {
    const fallback = { view: "grid", room: ports[0] };
    try {
      const saved = JSON.parse(sessionStorage.getItem(viewStorageKey) ?? "null");
      if (saved === null || typeof saved !== "object") return fallback;
      if (!viewNames.includes(saved.view) || !ports.includes(saved.port)) return fallback;
      return { view: saved.view, room: saved.port };
    } catch {
      return fallback;
    }
  }
  function saveView(state) {
    try {
      sessionStorage.setItem(viewStorageKey, JSON.stringify({ view: state.view, port: state.room }));
    } catch {}
  }`
}
