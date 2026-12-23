// 生きている所在とハブの子の今を読み、ハブが並べる行にする。

import { basename } from "node:path"

import { roomName } from "../../src/browser/components/frame/screen-nav/domain/room.ts"
import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import {
  defaultInstanceLocationDir,
  type InstanceLocation,
} from "../../src/server/view-server/adapter/instance-location-file.ts"
import { queryGit } from "../shared/git-query.ts"
import { readServingInstanceLocations } from "../shared/live-instance-location.ts"
import type { Room } from "./room-grid.ts"
import { readRoomRepository, ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import {
  type HubChildState,
  hubChildrenOf,
  type ListedLocation,
  listedLocations,
  type RoomSlot,
  type RowOnlySlot,
  type RunningSlot,
} from "./room-slot.ts"

/** 生きている所在を読んで並べるものを持ち主つきの部屋にし、ハブの子の起動中・失敗を行にして足す。 */
export function scanRooms(children: readonly HubChildState[]): readonly RoomSlot[] {
  const rooms = servingRooms(children).map(({ location, owner }): RunningSlot => ({
    kind: "running",
    room: buildRoom(location),
    owner,
  }))
  return [...rooms, ...children.flatMap((state) => rowOnlySlot(state))]
}

/** 生きている所在のうち、ハブが今並べる部屋の所在と持ち主。 */
export function servingRooms(children: readonly HubChildState[]): readonly ListedLocation[] {
  return listedLocations(
    readServingInstanceLocations(defaultInstanceLocationDir()),
    hubChildrenOf(children),
  )
}

/**
 * 準備中・起動中・失敗の子の行。準備中は準備の段の、起動中は部屋の段の起動中の行にする。
 * 作業ツリーとリポジトリは部屋と同じ読み方で cwd から読み、まだ無い置き場の行は `repositoryCwd` からリポジトリを読む。
 */
function rowOnlySlot(state: HubChildState): readonly RowOnlySlot[] {
  if (state.kind === "running" || state.kind === "stopping") {
    return []
  }
  const repositoryCwd = state.kind === "starting" ? undefined : state.repositoryCwd
  const repository = readRoomRepository(repositoryCwd ?? state.cwd, userHomeDir())
  const place = {
    index: state.index,
    cwd: state.cwd,
    logPath: state.logPath,
    worktree: basename(state.cwd),
    ...(repository === undefined ? {} : { repository }),
    ...(repositoryCwd === undefined ? {} : { repositoryCwd }),
  }
  switch (state.kind) {
    case "preparing":
      return [{ ...place, kind: "starting", step: state.step }]
    case "starting":
      return [{ ...place, kind: "starting", step: "room" }]
    case "failed":
      return [
        {
          ...place,
          kind: "failed",
          reason: state.reason,
          ...(state.message === undefined ? {} : { message: state.message }),
        },
      ]
  }
}

/** 部屋1件ぶんの表示用の情報を組み立てる。ブランチ・リポジトリが取れないときは欄を空けるだけでマスは出す。 */
function buildRoom(location: InstanceLocation): Room {
  const repository = readRoomRepository(location.cwd, userHomeDir())
  return {
    port: location.port,
    name: roomName(location.port),
    url: location.url,
    cwd: location.cwd,
    worktree: basename(location.cwd),
    branch: gitBranch(location.cwd),
    ...(repository === undefined ? {} : { repository }),
  }
}

/** その cwd で `git branch --show-current` を引く。取れない・時間切れ・detached HEAD なら undefined。 */
function gitBranch(cwd: string): string | undefined {
  const branch = queryGit(cwd, ["branch", "--show-current"], {
    timeoutMs: ROOM_GIT_TIMEOUT_MS,
  })?.trim()
  return branch === "" ? undefined : branch
}
