// ホストの配線。設定でホストの実装を選び、レポートのパスを開くコマンドとタブの知らせのコマンドの中身を組む。

import type { HostKind } from "../server/core/config.ts"
import { createBrowserHost } from "../server/host/adapter/browser-host.ts"
import { createCmuxHost } from "../server/host/adapter/cmux-host.ts"
import { createNoneHost } from "../server/host/adapter/none-host.ts"
import { createOrcaHost } from "../server/host/adapter/orca-host.ts"
import type { HostCommandPorts } from "../server/host/core/host-command.ts"
import type { Host } from "../server/host/core/host.ts"
import { openTrackedFile } from "../server/host/core/tracked-file.ts"
import { sendViewNotice } from "../server/host/core/view-notice.ts"
import { listRepositoryFiles } from "../server/repository/adapter/repository-file.ts"
import { worktreeNameOf } from "../server/session-driver/core/session/session-catalog.ts"
import type { SessionWorkplace } from "./session-workplace.ts"

/** `TSUKUMO_HOST` で選んだホストの実装を作る。 */
export function createHost(kind: HostKind, cmuxWorkspaceId?: string): Host {
  switch (kind) {
    case "orca":
      return createOrcaHost()
    case "cmux":
      return createCmuxHost({ workspaceId: cmuxWorkspaceId })
    case "browser":
      return createBrowserHost()
    case "none":
      return createNoneHost()
  }
}

/** `viewUrl` は `showView` に渡すのと同じビューの URL で、タブの知らせの送り先になる。 */
export function wireHost(
  workplace: SessionWorkplace,
  host: Host,
  viewUrl: string,
): { readonly commands: HostCommandPorts } {
  const noticeTarget = { url: viewUrl, worktree: worktreeNameOf(workplace.cwd, undefined) ?? "" }
  return {
    commands: {
      openFile: (path) =>
        openTrackedFile(
          path,
          async () => (await listRepositoryFiles(workplace.cwd)).paths,
          (tracked) => host.openFile({ path: tracked, cwd: workplace.cwd }),
        ),
      noticeView: (notice) => sendViewNotice(host, noticeTarget, notice),
    },
  }
}
