// サイドバーの部屋の行。部屋とページの状態から値を選び、共通の行（`SessionRow`）に渡す。

import type { ReactElement } from "react"

import { SessionRow } from "../../../../frame/session-sidebar/components/session-row/session-row.tsx"
import type { MenuSection } from "../../../../ui/menu/menu.tsx"
import type { HubRoom } from "../../domain/hub-snapshot.ts"
import { roomRowViewOf } from "../../domain/room-row-view.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"

/** 押すと一覧でこの部屋を開く。 */
export function RoomRow(props: {
  readonly room: HubRoom
  readonly page: HubPageModel
  readonly worktreeState: string
  readonly menu: readonly MenuSection[]
  /** 操作を送っているあいだ、⋯ を押せなくする。 */
  readonly busy: boolean
}): ReactElement {
  const { room, page } = props
  const view = roomRowViewOf({
    room,
    view: page.view,
    entry: page.statuses.get(room.port),
    digest: page.digests.get(room.port),
  })
  return (
    <SessionRow
      number={room.number}
      numberAttributes={{
        "data-owner": room.owner.kind,
        "data-key-ready": String(page.keyReady.has(room.port)),
      }}
      name={room.name}
      place={room.place}
      worktreeState={props.worktreeState}
      status={view.status}
      opened={view.opened}
      face={view.face}
      accent={view.accent}
      speech={view.speech}
      speechExpanded={page.openedSpeeches.get(room.port) === view.speech}
      onSpeechExpanded={(speech, expanded) => {
        page.onInput({ kind: "speech-expanded", port: room.port, speech, expanded })
      }}
      progress={view.progress}
      onOpen={() => {
        page.onInput({ kind: "row", port: room.port })
      }}
      menu={props.menu}
      busy={props.busy}
    />
  )
}
