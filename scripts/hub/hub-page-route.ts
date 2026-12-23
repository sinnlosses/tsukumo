// ハブのサーバの配信の口（`GET`）。ハブのページ（React のページの殻・組み立て物・表示の形）と、ページが読み直すものを返す。
// 表示の形（snapshot）は読み込むたびに部屋を拾い直して組み立てる。

import type { ServerResponse } from "node:http"

import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { bundledFileOf } from "../../src/server/view-server/adapter/build/bundle.ts"
import { writeBundledAsset } from "../../src/server/view-server/adapter/view-response.ts"
import { type HubExchange, type HubServerOptions, writeText } from "./hub-exchange.ts"
import { scanRooms } from "./hub-room-scan.ts"
import { buildHubShell, HUB_CONTENT_SECURITY_POLICY } from "./hub-shell.ts"
import { buildHubSnapshot, type HubView } from "./hub-snapshot.ts"
import { readRepositoryWorktrees, roomlessWorktreesOf } from "./hub-worktree.ts"
import { pathExists } from "./path-probe.ts"
import type { RoomGridRoute } from "./room-grid.ts"
import type { HubChildState } from "./room-slot.ts"
import { creationChoiceOf } from "./worktree-create.ts"
import { readCreationChoices } from "./worktree-git.ts"
import { removableWorktreePaths } from "./worktree-remove.ts"
import { readWorktreeStates } from "./worktree-state-read.ts"

type PageKind = "grid" | "snapshot" | "asset" | "worktree-states" | "revision"

type RouteOf<K extends PageKind> = K extends "asset"
  ? { readonly kind: K; readonly name: string }
  : { readonly kind: K }

export type PageRoute<K extends PageKind = PageKind> = { [P in K]: RouteOf<P> }[K]

type Handlers = {
  readonly [K in PageKind]: (exchange: HubExchange, route: RouteOf<K>) => Promise<void> | void
}

const PAGE_HANDLERS = {
  grid: handleGrid,
  snapshot: handleSnapshot,
  asset: handleAsset,
  "worktree-states": handleWorktreeStates,
  revision: handleRevision,
} satisfies Handlers

export function isPageRoute(
  route: Exclude<RoomGridRoute, { readonly kind: "forbidden" | "not-found" }>,
): route is Extract<RoomGridRoute, { readonly kind: PageKind }> {
  return Object.hasOwn(PAGE_HANDLERS, route.kind)
}

export async function answerPageRoute(exchange: HubExchange, route: PageRoute): Promise<void> {
  await callHandler(exchange, route.kind, route)
}

function callHandler<K extends PageKind>(
  exchange: HubExchange,
  kind: K,
  route: RouteOf<K>,
): Promise<void> | void {
  const handler: Handlers[K] = PAGE_HANDLERS[kind]
  return handler(exchange, route)
}

function handleGrid({ response, hub }: HubExchange): void {
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-security-policy": HUB_CONTENT_SECURITY_POLICY,
  })
  response.end(buildHubShell(hub.readAppearanceColor()))
}

function handleSnapshot({ response, hub, removal, states }: HubExchange): void {
  response.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  })
  response.end(JSON.stringify(buildHubSnapshot(readHubView(hub, states, removal.hubCheckout))))
}

function handleAsset({ request, response, hub }: HubExchange, route: RouteOf<"asset">): void {
  const file = bundledFileOf("hub", hub.pageBundle, route.name)
  if (file === undefined) {
    writeText(response, 404, "not found\n")
    return
  }
  writeBundledAsset(
    request,
    response,
    { kind: "bundle", bundle: hub.pageBundle },
    file.contentType,
    () => file.content,
  )
}

async function handleWorktreeStates({ response, hub, states }: HubExchange): Promise<void> {
  const repositories = readRepositoryWorktrees(scanRooms(states), hub.cwd, userHomeDir(), false)
  const readings = await readWorktreeStates(
    repositories.flatMap(({ worktrees }) => worktrees.map(({ path }) => path)),
  )
  writeJson(response, { states: readings })
}

function handleRevision({ response, hub }: HubExchange): void {
  writeJson(response, { revision: hub.children.revision() })
}

/**
 * snapshot が映すもの。部屋を拾い直し、作業ツリー・追加の選択肢・消せるパス・版を1回の要求ぶん読む。
 * 「全部止めて終わる」で止まるのはハブが起こした部屋だけ。
 */
function readHubView(
  hub: HubServerOptions,
  states: readonly HubChildState[],
  hubCheckout: string,
): HubView {
  const slots = scanRooms(states)
  const repositories = readRepositoryWorktrees(slots, hub.cwd, userHomeDir(), true)
  return {
    slots,
    repositories,
    addRoom: {
      worktrees: roomlessWorktreesOf(repositories),
      creations: repositories.flatMap((entry) => {
        const [main] = entry.worktrees
        const choices = main === undefined ? undefined : readCreationChoices(main.path)
        const creation =
          choices === undefined ? undefined : creationChoiceOf(entry, choices, pathExists)
        return creation === undefined ? [] : [creation]
      }),
      home: userHomeDir(),
    },
    removableWorktrees: removableWorktreePaths({ repositories, slots, hubCheckout }),
    stopAllRoomPorts: slots.flatMap((slot) =>
      slot.kind === "running" && slot.owner.kind === "spawned" ? [slot.room.port] : [],
    ),
    revision: hub.children.revision(),
    canBringToFront: hub.host.bringViewToFront !== undefined,
    listWidth: hub.readListWidth(),
  }
}

function writeJson(response: ServerResponse, value: unknown): void {
  response.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(JSON.stringify(value))
}
