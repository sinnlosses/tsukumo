// レジストリにセッションを加える・閉じる・サーバを終える・起こし直す手続き。形は `sessionRegistryContract`。
// 照合は束ねる側のミドルウェアが済ませているので、ここは受け手へ委ね、受け付けなかったことを契約のエラーに訳すだけ。

import { implement } from "@orpc/server"

import { sessionRegistryContract } from "../../../shared/contract/session-registry.ts"
import { refusedUnlessAccepted } from "../../adapter/command-refusal.ts"
import type { SessionRegistryCommands } from "../core/session-registry-command.ts"

export type SessionRegistryProcedurePorts = { readonly sessionRegistry: SessionRegistryCommands }

export function sessionRegistryProcedure({ sessionRegistry }: SessionRegistryProcedurePorts) {
  const procedure = implement(sessionRegistryContract)
  return procedure.router({
    add: procedure.add.handler(async ({ input, errors }) => {
      const addition = await sessionRegistry.add(input.cwd)
      if (addition.kind === "refused") {
        throw errors.REFUSED({ data: { reason: addition.reason } })
      }
      return addition.slot
    }),
    close: procedure.close.handler(({ input, errors }) =>
      refusedUnlessAccepted(Promise.resolve(sessionRegistry.close(input.slot)), errors),
    ),
    dismissRestoration: procedure.dismissRestoration.handler(({ input, errors }) =>
      refusedUnlessAccepted(
        Promise.resolve(sessionRegistry.dismissRestoration(input.slot)),
        errors,
      ),
    ),
    stopServer: procedure.stopServer.handler(() => {
      sessionRegistry.stopServer()
    }),
    restartServer: procedure.restartServer.handler(() => sessionRegistry.restartServer()),
  })
}
