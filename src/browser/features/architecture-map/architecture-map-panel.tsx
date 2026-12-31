// サイドバーの「地図」のタブの中身。頭はミニマップと「広げる」、その下は選んだ箱の名前と縮尺、
// 役割（summary）・目的（purpose）はどのレイヤーでも出し、その下は選んだレイヤーの項目だけを出す。
// 構造は概要・配置先・数・エントリポイント・用語・依存先と依存元、理由は決定の記録と意図したつながり、変化は変更頻度。
// 何も選んでいないときはリポジトリの見出しの下に、レイヤーごとの一覧を出す。地図が読めないときは理由の1行だけを出す。

import { type ReactElement, useState } from "react"

import type { MapUnreadableReason } from "../../../shared/architecture-map/architecture-map.ts"
import type { MapReady, MapView, MapViewBox } from "../../../shared/architecture-map/map-view.ts"
import {
  BreadcrumbTrail,
  type Crumb,
} from "../../components/ui/breadcrumb-trail/breadcrumb-trail.tsx"
import { Button } from "../../components/ui/button/button.tsx"
import { MAP_LEVEL_TEXT } from "../../domain/map-box-mention.ts"
import styles from "./architecture-map-panel.module.css"
import {
  type MapLayer,
  type SelectedBox,
  useArchitectureMapSelection,
} from "./architecture-map-selection.ts"
import { ArchitectureMapDiagram } from "./components/architecture-map-diagram.tsx"
import { MapBoxConnections } from "./components/map-box-connection-list.tsx"
import { MapBoxCounts } from "./components/map-box-count.tsx"
import { MapBoxEntrypoints } from "./components/map-box-entrypoint.tsx"
import {
  BoxChange,
  BoxReason,
  RepositoryChange,
  RepositoryReason,
} from "./components/map-layer-description.tsx"
import { MapLayerLegend } from "./components/map-layer-legend.tsx"
import { MapLayerSwitch } from "./components/map-layer-switch.tsx"
import { BoxSign, RepositorySign } from "./components/map-sign-description.tsx"
import { useArchitectureMapOverview, useMapSinceViewed } from "./use-architecture-map.ts"

const UNREADABLE_TEXT = {
  "not-json": "地図のファイルが壊れていて読めません（JSON ではありません）",
  "off-contract": "地図のファイルが壊れていて読めません（契約に沿っていません）",
  "too-large": "地図のファイルが大きすぎて読めません",
  "read-failed": "地図のファイルを開けませんでした",
  "newer-version": "地図のファイルが新しい版で、この画面は読めません",
} as const satisfies Record<MapUnreadableReason, string>

export function ArchitectureMapPanel(): ReactElement {
  const response = useArchitectureMapOverview()
  if (response.kind === "unreadable") {
    return <p className={styles["panel-notice"]}>{UNREADABLE_TEXT[response.reason]}</p>
  }
  if (response.kind !== "ready") {
    return <p className={styles["panel-notice"]}>地図はありません</p>
  }
  return <ReadyPanel ready={response} />
}

function ReadyPanel(props: { readonly ready: MapReady }): ReactElement {
  const selected = useArchitectureMapSelection((state) => state.selected)
  const selectBox = useArchitectureMapSelection((state) => state.selectBox)
  const clearSelection = useArchitectureMapSelection((state) => state.clearSelection)
  const expand = useArchitectureMapSelection((state) => state.expand)
  const layer = useArchitectureMapSelection((state) => state.layer)
  const lit = useArchitectureMapSelection((state) => state.lit)
  const litView = useArchitectureMapSelection((state) => state.litView)
  const sinceViewed = useMapSinceViewed()
  const { view } = props.ready
  // 会話で指された箱は、その箱がある図（中・小の箱は親の図）で描く。画面で選んだときは全体の図のまま
  const baseView = selected?.by === "conversation" ? selected.view : view
  // 触れているバッジの箱が今の図に無いときは、その箱がある図に一時的に替える
  const shownView =
    lit !== undefined && litView !== undefined && !baseView.boxes.some((box) => box.id === lit)
      ? litView
      : baseView
  return (
    <div className={styles["panel"]}>
      <BreadcrumbTrail
        variant="supporting"
        label="地図の段"
        crumbs={crumbsOf({
          overview: view,
          selected,
          select: (box) => {
            selectBox({ box, view, by: "screen" })
          },
          clear: clearSelection,
        })}
      />
      <div className={styles["panel-head"]}>
        <div className={styles["panel-minimap"]}>
          <ArchitectureMapDiagram
            view={shownView}
            form="mini"
            layer={layer}
            sinceViewed={sinceViewed}
            {...(selected === undefined ? {} : { selectedId: selected.box.id })}
            {...(lit === undefined ? {} : { litId: lit })}
            onSelect={(box) => {
              selectBox({ box, view: shownView, by: "screen" })
            }}
          />
        </div>
        <div className={styles["panel-actions"]}>
          <div className={styles["panel-layer"]}>
            <MapLayerSwitch />
          </div>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className=""
            onClick={expand}
          >
            広げる
          </Button>
        </div>
        {layer !== "structure" && <MapLayerLegend layer={layer} />}
      </div>
      {selected === undefined ? (
        <RepositoryDescription overview={props.ready.overview} view={view} layer={layer} />
      ) : (
        <BoxDescription box={selected.box} view={selected.view} overview={view} layer={layer} />
      )}
    </div>
  )
}

/**
 * 「全体」＋選んだ箱の親（その箱がある図の焦点）＋選んだ箱。
 * 「全体」は選びを外し、親の段は全体の図にある箱ならその箱を選び、無ければ選びを外す。
 */
function crumbsOf(args: {
  readonly overview: MapView
  readonly selected?: SelectedBox
  readonly select: (box: MapViewBox) => void
  readonly clear: () => void
}): readonly Crumb[] {
  const whole: Crumb = { key: "whole", title: "全体", onSelect: args.clear }
  const { selected } = args
  if (selected === undefined) {
    return [whole]
  }
  const { focus } = selected.view
  const parent: readonly Crumb[] =
    focus === undefined || focus.id === selected.box.id
      ? []
      : [
          {
            key: `parent:${focus.id}`,
            title: focus.title,
            onSelect: () => {
              const box = args.overview.boxes.find((candidate) => candidate.id === focus.id)
              if (box === undefined) {
                args.clear()
              } else {
                args.select(box)
              }
            },
          },
        ]
  return [
    whole,
    ...parent,
    { key: `box:${selected.box.id}`, title: selected.box.title, onSelect: args.clear },
  ]
}

function RepositoryDescription(props: {
  readonly overview?: string
  readonly view: MapView
  readonly layer: MapLayer
}): ReactElement {
  return (
    <section className={styles["panel-body"]} aria-label="リポジトリの概要">
      <h3 className={styles["panel-title"]}>リポジトリ</h3>
      {props.layer === "structure" && props.overview !== undefined && (
        <p className={styles["panel-text"]}>{props.overview}</p>
      )}
      {props.layer === "reason" && <RepositoryReason overview={props.view} />}
      {props.layer === "change" && <RepositoryChange overview={props.view} />}
      {props.layer === "sign" && <RepositorySign overview={props.view} />}
    </section>
  )
}

function BoxDescription(props: {
  readonly box: MapViewBox
  readonly view: MapView
  readonly overview: MapView
  readonly layer: MapLayer
}): ReactElement {
  const { box, view, layer } = props
  const parent = box.level === 3 ? view.focus : undefined
  return (
    <section className={styles["panel-body"]} aria-label={`${box.title}の説明`}>
      <h3 className={styles["panel-title"]}>
        {box.title}
        <span className={styles["panel-level"]}>{MAP_LEVEL_TEXT[box.level]}</span>
      </h3>
      {parent !== undefined && (
        <p className={styles["panel-parent"]}>
          {parent.title}
          {parent.summary !== undefined && `（${parent.summary}）`}の中
        </p>
      )}
      {box.summary !== undefined && <p className={styles["panel-text"]}>{box.summary}</p>}
      {box.purpose !== undefined && <p className={styles["panel-text"]}>{box.purpose}</p>}
      {layer === "structure" && <BoxStructure box={box} view={view} />}
      {layer === "reason" && <BoxReason box={box} view={view} overview={props.overview} />}
      {layer === "change" && <BoxChange box={box} view={view} />}
      {layer === "sign" && <BoxSign box={box} view={view} />}
    </section>
  )
}

function BoxStructure(props: { readonly box: MapViewBox; readonly view: MapView }): ReactElement {
  const { box, view } = props
  const paths = box.foldedPaths ?? box.paths
  const terms = box.links?.terms ?? []
  const entrypoints = box.entrypoints ?? []
  return (
    <>
      {box.overview !== undefined && <p className={styles["panel-text"]}>{box.overview}</p>}
      {paths.length > 0 && <PathList key={box.id} paths={paths} />}
      {!box.external && <MapBoxCounts fileCount={box.fileCount} childCount={box.childCount} />}
      {entrypoints.length > 0 && <MapBoxEntrypoints entrypoints={entrypoints} />}
      {terms.length > 0 && <SmallList label="用語" items={terms} />}
      <MapBoxConnections key={`connections:${box.id}`} boxId={box.id} view={view} />
    </>
  )
}

const PATHS_SHOWN_COUNT = 3

/** 畳んだパス。3件を超えるときは先頭 3件と「ほか n 件」の行にし、押すと全部を出す。 */
function PathList(props: { readonly paths: readonly string[] }): ReactElement {
  const [opened, setOpened] = useState(false)
  const hiddenCount = props.paths.length - PATHS_SHOWN_COUNT
  const folded = hiddenCount > 0 && !opened
  return (
    <>
      <SmallList
        label="パス"
        items={folded ? props.paths.slice(0, PATHS_SHOWN_COUNT) : props.paths}
      />
      {folded && (
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["panel-expand"]}
          onClick={() => {
            setOpened(true)
          }}
        >
          {`ほか ${String(hiddenCount)} 件`}
        </Button>
      )}
    </>
  )
}

function SmallList(props: {
  readonly label: string
  readonly items: readonly string[]
}): ReactElement {
  return (
    <div className={styles["panel-small"]}>
      <span className={styles["panel-small-label"]}>{props.label}</span>
      <span>{props.items.join("・")}</span>
    </div>
  )
}
