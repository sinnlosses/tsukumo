// ハブのサーバの口のパスとクエリの名前。サーバの振り分け（`HUB_ROUTES`）とページの要求が同じ表から組む。
// 鍵と送り手の照合はサーバだけが持つ。

export const HUB_ROUTE_PATHS = {
  grid: "/room-grid",
  "grid-next": "/room-grid/next",
  snapshot: "/room-grid/snapshot",
  "bring-to-front": "/room-grid/bring-to-front",
  reopen: "/room-grid/reopen",
  "stop-all": "/room-grid/stop-all",
  "add-room": "/room-grid/add",
  "create-worktree": "/room-grid/worktree-create",
  "inspect-worktree": "/room-grid/worktree-inspect",
  "remove-worktree": "/room-grid/worktree-remove",
  "stop-room": "/room-grid/stop",
  "restart-room": "/room-grid/restart",
  "open-room-log": "/room-grid/log",
  revision: "/room-grid/revision",
  "worktree-states": "/room-grid/worktree-states",
} as const satisfies Record<string, string>

/** 組み立て物（`dist/hub/`）の口。接頭辞の後ろの1段が組み立て物の名前で、鍵を求めない。 */
export const HUB_ASSET_PATH_PREFIX = "/room-grid/assets/"

/** `bring-to-front` の宛先の部屋の port。 */
export const PORT_QUERY_NAME = "port"

/** 部屋の操作の宛先の子の番号。 */
export const CHILD_QUERY_NAME = "child"
