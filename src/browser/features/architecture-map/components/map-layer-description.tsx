// 説明の枠の、理由と変化のレイヤーの項目。構造の項目は説明の枠の側が持つ。
// 箱を選んだときは選んだ図（selected）の箱と意図したエッジを、何も選んでいないときと親の記録は全体の図（overview）を読む。

import type { ReactElement, ReactNode } from "react"

import type {
  MapView,
  MapViewAdr,
  MapViewBox,
} from "../../../../shared/architecture-map/map-view.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { useSession } from "../../../stores/session.ts"
import { intendedEdgeListOf } from "../domain/map-intended-edge-list.ts"
import { commitsSinceViewedOf } from "../domain/map-since-viewed.ts"
import { useMapSinceViewed } from "../use-architecture-map.ts"
import { MapBoxChangeFrequency } from "./map-box-change-frequency.tsx"
import edgeStyles from "./map-intended-edge.module.css"
import styles from "./map-layer-description.module.css"

const GROUPED = new Intl.NumberFormat("en-US")

export function BoxReason(props: {
  readonly box: MapViewBox
  readonly view: MapView
  readonly overview: MapView
}): ReactElement {
  const { box, view, overview } = props
  const adrs = box.adrs ?? []
  const parent = overview.boxes.find((candidate) => candidate.id === view.focus?.id)
  const parentAdrs = parent?.adrs ?? []
  return (
    <>
      <Section label="決定の記録">
        {adrs.length > 0 ? <AdrList adrs={adrs} /> : <span>このモジュールを名指す記録は無い</span>}
      </Section>
      {adrs.length === 0 && parent !== undefined && parentAdrs.length > 0 && (
        <Section label={`親の${parent.title}の決定の記録`}>
          <AdrList adrs={parentAdrs} />
        </Section>
      )}
      <IntendedEdges box={box} view={view} />
    </>
  )
}

export function BoxChange(props: {
  readonly box: MapViewBox
  readonly view: MapView
}): ReactElement | false {
  const { box, view } = props
  const sinceViewed = useMapSinceViewed()
  if (box.external) {
    return (
      <Section label="変更頻度（30日）">
        <span>外部のモジュールは集計の外</span>
      </Section>
    )
  }
  if (box.changeFrequency === undefined) {
    return false
  }
  const peers = view.boxes.filter(
    (candidate) =>
      candidate.level === box.level &&
      !candidate.external &&
      candidate.changeFrequency !== undefined,
  )
  const order =
    1 +
    peers.filter(
      (peer) => (peer.changeFrequency?.commitCount ?? 0) > (box.changeFrequency?.commitCount ?? 0),
    ).length
  const since = commitsSinceViewedOf(sinceViewed, box.id)
  return (
    <>
      {since !== undefined && (
        <Section label="前回の閲覧から">
          <Rows>
            <li className={styles["row"]}>
              <span>commits</span>
              <span>{`${GROUPED.format(since)}件`}</span>
            </li>
          </Rows>
        </Section>
      )}
      <MapBoxChangeFrequency
        changeFrequency={box.changeFrequency}
        rank={{ order, total: peers.length }}
      />
    </>
  )
}

export function RepositoryReason(props: { readonly overview: MapView }): ReactElement {
  const withAdrs = props.overview.boxes.filter((box) => (box.adrs ?? []).length > 0)
  const ordered = [
    ...withAdrs.filter((box) => !box.external),
    ...withAdrs.filter((box) => box.external),
  ]
  return (
    <Section label="決定の記録のあるモジュール">
      {ordered.length === 0 ? (
        <span>なし</span>
      ) : (
        <Rows>
          {ordered.map((box) => (
            <li key={box.id} className={styles["row"]}>
              <span>{box.title}</span>
              <span>{(box.adrs ?? []).map((adr) => adr.number ?? adr.title).join("・")}</span>
            </li>
          ))}
        </Rows>
      )}
    </Section>
  )
}

export function RepositoryChange(props: { readonly overview: MapView }): ReactElement {
  const sinceViewed = useMapSinceViewed()
  const counted = props.overview.boxes
    .flatMap((box) =>
      box.changeFrequency === undefined
        ? []
        : [{ id: box.id, title: box.title, count: box.changeFrequency.commitCount }],
    )
    .toSorted((a, b) => b.count - a.count)
  const changed = props.overview.boxes
    .flatMap((box) => {
      const count = commitsSinceViewedOf(sinceViewed, box.id) ?? 0
      return count > 0 ? [{ id: box.id, title: box.title, count }] : []
    })
    .toSorted((a, b) => b.count - a.count)
  return (
    <>
      {sinceViewed.kind === "diff" && (
        <Section label="前回の閲覧から変わった順（commits）">
          <CountRows entries={changed} />
        </Section>
      )}
      <Section label="変更の多い順（30日の commits）">
        <CountRows entries={counted} />
      </Section>
    </>
  )
}

export function Section(props: {
  readonly label: string
  readonly children: ReactNode
  /** ラベルの行の右に置く操作。 */
  readonly action?: ReactNode
}): ReactElement {
  return (
    <div className={styles["section"]}>
      {props.action === undefined ? (
        <span className={styles["label"]}>{props.label}</span>
      ) : (
        <div className={styles["labelRow"]}>
          <span className={styles["label"]}>{props.label}</span>
          {props.action}
        </div>
      )}
      {props.children}
    </div>
  )
}

export function Rows(props: { readonly children: ReactNode }): ReactElement {
  return <ul className={styles["rows"]}>{props.children}</ul>
}

function CountRows(props: {
  readonly entries: readonly {
    readonly id: string
    readonly title: string
    readonly count: number
  }[]
}): ReactElement {
  if (props.entries.length === 0) {
    return <span>なし</span>
  }
  return (
    <Rows>
      {props.entries.map((entry) => (
        <li key={entry.id} className={styles["row"]}>
          <span>{entry.title}</span>
          <span>{`${GROUPED.format(entry.count)}件`}</span>
        </li>
      ))}
    </Rows>
  )
}

function IntendedEdges(props: {
  readonly box: MapViewBox
  readonly view: MapView
}): ReactElement | false {
  const { box, view } = props
  const { reasoned, unreasoned } = intendedEdgeListOf(box, view)
  if (reasoned.length === 0 && unreasoned.length === 0) {
    return false
  }
  const prefix = reasoned.length > 0 ? "ほか " : ""
  return (
    <Section label="意図したつながり">
      <Rows>
        {reasoned.map((entry) => (
          <li key={entry.key} className={edgeStyles["edge"]}>
            <span>{`${entry.direction === "out" ? "→" : "←"} ${entry.counterpart}`}</span>
            <span>{entry.reason}</span>
            <span className={edgeStyles["origin"]}>{entry.origin}</span>
          </li>
        ))}
        {unreasoned.map((entry) => (
          <li key={entry.origin} className={styles["row"]}>
            {`${prefix}${entry.origin} ${String(entry.count)}本`}
          </li>
        ))}
      </Rows>
    </Section>
  )
}

/** 決定の記録。行（番号と題）を押すと、そのファイルをエディタで開く。 */
function AdrList(props: { readonly adrs: readonly MapViewAdr[] }): ReactElement {
  const dispatch = useSession((session) => session.dispatch)
  return (
    <>
      {props.adrs.map((adr) => (
        <Button
          key={adr.path}
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["adr"]}
          onClick={() => {
            void dispatch.host.openFile({ path: adr.path })
          }}
        >
          {adr.number === undefined ? adr.title : `${adr.number} ${adr.title}`}
        </Button>
      ))}
    </>
  )
}
