import type { SessionRegistryCommands } from "../../src/server/session/core/session-registry-command.ts"

/** レジストリの手続き（セッションを加える・閉じる・サーバを終える）を呼ばないテストに渡す受け手。 */
export const UNUSED_SESSION_REGISTRY_COMMANDS: SessionRegistryCommands = {
  add: () => Promise.reject(new Error("セッションを加える手続きは使わない")),
  close: () => {
    throw new Error("セッションを閉じる手続きは使わない")
  },
  dismissRestoration: () => {
    throw new Error("戻せなかった行を消す手続きは使わない")
  },
  stopServer: () => {
    throw new Error("サーバを終える手続きは使わない")
  },
  restartServer: () => Promise.reject(new Error("サーバを起こし直す手続きは使わない")),
}
