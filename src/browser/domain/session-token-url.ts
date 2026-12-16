// 経路に起動トークン（`SESSION_TOKEN_QUERY_NAME`）を足した URL を組み立てる。
// トークンは今開いているページの URL（`pageUrl`。呼ぶ側が `window.location.href` を渡す）から読む（`showView` に渡す URL に乗って配られたもの）。
//
// トークンが無いとき（未起動のページを直接開いたときなど）は空文字を送る。
// 拒むのはサーバ側（`hasStartupToken`・`rpcGuard`）なので、ここでは「無い」を握りつぶさずそのまま伝える。
//
// 返すのは相対パス+クエリだけで、プロトコルとホストは付けない。

import { SESSION_TOKEN_QUERY_NAME } from "../../shared/view-server/session-socket.ts"

/** ページの URL のクエリに、空でない起動トークンがあるか。無い URL はサーバが必ず断る。 */
export function hasSessionToken(pageUrl: string): boolean {
  return (new URL(pageUrl).searchParams.get(SESSION_TOKEN_QUERY_NAME) ?? "") !== ""
}

export function sessionTokenUrl(path: string, pageUrl: string): string {
  const token = new URL(pageUrl).searchParams.get(SESSION_TOKEN_QUERY_NAME) ?? ""
  const query = new URLSearchParams({ [SESSION_TOKEN_QUERY_NAME]: token })
  return `${path}?${query.toString()}`
}
