import type { SessionRegistryCommands } from "../../src/server/session/core/session-registry-command.ts"

/** セッションを加える・閉じる手続きを呼ばないテストに渡す受け手。 */
export const UNUSED_SESSION_REGISTRY_COMMANDS: SessionRegistryCommands = {
  add: () => Promise.reject(new Error("セッションを加える手続きは使わない")),
  close: () => {
    throw new Error("セッションを閉じる手続きは使わない")
  },
}
