// ホストの配線。設定でホストの実装を選び、レポートのパスを開くコマンドの中身を組む。

import type { Config } from "../server/core/config.ts"
import { createBrowserHost } from "../server/host/adapter/browser-host.ts"
import { createCmuxHost } from "../server/host/adapter/cmux-host.ts"
import { createNoneHost } from "../server/host/adapter/none-host.ts"
import type { HostCommandPorts } from "../server/host/core/host-command.ts"
import type { Host } from "../server/host/core/host.ts"
import { openTrackedFile } from "../server/host/core/tracked-file.ts"
import { listRepositoryFiles } from "../server/repository/adapter/repository-file.ts"
import type { SessionWorkplace } from "./session-workplace.ts"

/** `TSUKUMO_HOST` で選んだホストの実装を作る。 */
export function createHost(
  config: Pick<Config, "host" | "cmuxWorkspaceId" | "inheritedEnv">,
): Host {
  switch (config.host) {
    case "cmux":
      return createCmuxHost({ workspaceId: config.cmuxWorkspaceId, env: config.inheritedEnv })
    case "browser":
      return createBrowserHost()
    case "none":
      return createNoneHost()
  }
}

export function wireHost(
  workplace: SessionWorkplace,
  host: Host,
): { readonly commands: HostCommandPorts } {
  return {
    commands: {
      openFile: (path) =>
        openTrackedFile(
          path,
          async () => (await listRepositoryFiles(workplace.cwd)).paths,
          (tracked) => host.openFile({ path: tracked, cwd: workplace.cwd }),
        ),
    },
  }
}
