// 起こし直しの配線。動いているサーバの側の段取り（`createServerHandover`）に、組み立て・後継の起動・レジストリの封と保存を渡す。

import type { Server } from "node:net"

import type { Config } from "../server/core/config.ts"
import { launchSuccessorServer } from "../server/resident/adapter/resident-launch.ts"
import { defaultServerLogDir } from "../server/resident/adapter/server-log.ts"
import {
  createServerHandover,
  type ServerHandover,
} from "../server/resident/core/server-handover.ts"
import { writeSavedSessions } from "../server/session/adapter/session-registry-file.ts"
import { createRegistrySeal, type RegistrySeal } from "../server/session/core/registry-seal.ts"
import { keepSessionRegistrySaved } from "../server/session/core/session-registry-save.ts"
import {
  buildUiBundle,
  builtUiDir,
  readUiBundle,
} from "../server/view-server/adapter/build/bundle.ts"
import type { InstancePlace } from "./instance-place.ts"
import type { StartupAssembly } from "./startup-assembly.ts"

export type WiredServerHandover = ServerHandover<Server> & { readonly seal: RegistrySeal }

/** 常駐のサーバ。呼んだときからセッションレジストリを保存し続ける。 */
export function wireServerHandover(options: {
  readonly config: Config
  readonly startup: StartupAssembly
  readonly checkoutRoot: string
  readonly place: Pick<InstancePlace, "lockFd">
}): WiredServerHandover {
  const { config, startup, checkoutRoot, place } = options
  const seal = createRegistrySeal()
  return {
    seal,
    ...createServerHandover<Server>({
      refreshBundle: async () => {
        const stored = await readUiBundle()
        return stored.kind === "ok" && !stored.outdated
          ? { kind: "ok" }
          : await buildUiBundle(builtUiDir())
      },
      launch: () =>
        launchSuccessorServer({
          checkoutRoot,
          env: config.inheritedEnv,
          logDir: defaultServerLogDir(),
          now: startup.context.now,
          lockFd: place.lockFd,
        }),
      seal,
      startSaving: () => saveSessionRegistry(startup),
      deadlineAfter: (milliseconds) => AbortSignal.timeout(milliseconds),
    }),
  }
}

/** 開発用のインスタンス。レジストリを保存せず、起こし直しも断る。 */
export function withoutServerHandover(): WiredServerHandover {
  return {
    seal: createRegistrySeal(),
    restart: () => Promise.resolve({ reason: "開発用のインスタンスは起こし直せない" }),
    stop: () => {},
  }
}

function saveSessionRegistry(startup: StartupAssembly): () => void {
  return keepSessionRegistrySaved({
    sessions: startup.sessions,
    write: (rows) => {
      writeSavedSessions(rows, (error) => {
        startup.reportFailure({ feature: "session", place: "session-registry-write" }, error)
      })
    },
  })
}
