// 面の頭のフェーズごとの所要時間（合計とフェーズの数の行・帯か横棒・一覧）を、値から直接描く。

import clsx from "clsx"
import type { ReactElement } from "react"
import { sumBy } from "remeda"

import type {
  PhaseBandRegionView,
  PhaseListRowView,
  PhaseTimesView,
  PhaseWaterfallGroupItemView,
} from "../../../../shared/report/report-phase-time.ts"
import { phaseTimesClassName } from "../markdown.tsx"

type Times = Extract<PhaseTimesView, { readonly kind: "times" }>

export function PhaseTimes(props: { readonly view: Times }): ReactElement {
  return (
    <div className={phaseTimesClassName("phase-times")}>
      <PhaseTimeSummary view={props.view} />
      <PhaseTimeList rows={props.view.rows} />
    </div>
  )
}

/** 合計とフェーズの数の行と、帯か横棒。一覧は持たない。 */
export function PhaseTimeSummary(props: { readonly view: Times }): ReactElement {
  const { totalText, chart, rows } = props.view
  return (
    <>
      <div className={phaseTimesClassName("phase-times-head")}>
        <span className={phaseTimesClassName("phase-times-total")}>{totalText}</span>
        <span className={phaseTimesClassName("phase-times-count")}>
          {`${String(phaseCount(rows))} フェーズ`}
        </span>
      </div>
      {chart.kind === "band" && (
        <div className={phaseTimesClassName("phase-band")} aria-hidden="true">
          {chart.regions.map((region, index) => (
            <BandRegion key={`${String(index)}:${region.title}`} region={region} />
          ))}
        </div>
      )}
      {chart.kind === "waterfall" && (
        <div className={phaseTimesClassName("phase-waterfall")} aria-hidden="true">
          {chart.lines.map((line, index) =>
            line.kind === "group" ? (
              <div
                key={`${String(index)}:group`}
                className={phaseTimesClassName("phase-waterfall-group")}
              >
                {line.items.map((item, itemIndex) => (
                  <WaterfallItem key={`${String(itemIndex)}:${item.title}`} item={item} />
                ))}
              </div>
            ) : (
              <WaterfallItem key={`${String(index)}:${line.title}`} item={line} />
            ),
          )}
        </div>
      )}
    </>
  )
}

function PhaseTimeList(props: { readonly rows: Times["rows"] }): ReactElement {
  return (
    <div role="table" aria-label="フェーズごとの所要時間">
      {props.rows.map((entry, index) =>
        entry.kind === "row" ? (
          <ListRow key={`${String(index)}:${entry.row.valueText}`} row={entry.row} />
        ) : (
          <div
            key={`${String(index)}:group`}
            className={phaseTimesClassName("phase-time-group")}
            role="rowgroup"
          >
            <ListRow row={entry.head} />
            {entry.inner.map((row, innerIndex) => (
              <ListRow key={`${String(innerIndex)}:${row.valueText}`} row={row} />
            ))}
          </div>
        ),
      )}
    </div>
  )
}

/** 一覧の行の数。並列のフェーズは頭の行（壁時計の区間）を数えず、中のフェーズを数える。 */
function phaseCount(rows: Times["rows"]): number {
  return sumBy(rows, (entry) => (entry.kind === "row" ? 1 : entry.inner.length))
}

function BandRegion(props: { readonly region: PhaseBandRegionView }): ReactElement {
  const { region } = props
  if (region.kind === "unknown") {
    return <span className={phaseTimesClassName("phase-band-unknown")} title={region.title} />
  }
  return (
    <span
      className={clsx(
        phaseTimesClassName("phase-band-segment"),
        region.longest && phaseTimesClassName("phase-band-longest"),
      )}
      title={region.title}
      style={{ flex: `${String(region.flexGrow)} 0 0` }}
    />
  )
}

function WaterfallItem(props: { readonly item: PhaseWaterfallGroupItemView }): ReactElement {
  const { item } = props
  const style = {
    marginLeft: `${String(item.marginLeftPercent)}%`,
    width: `${String(item.widthPercent)}%`,
  }
  if (item.kind === "wall") {
    return (
      <span
        className={clsx(
          phaseTimesClassName("phase-time-wall"),
          item.longest && phaseTimesClassName("phase-time-wall-longest"),
        )}
        title={item.title}
        style={style}
      />
    )
  }
  return (
    <div className={phaseTimesClassName("phase-waterfall-row")}>
      <span
        className={clsx(
          phaseTimesClassName("phase-waterfall-bar"),
          item.mark === "longest" && phaseTimesClassName("phase-waterfall-longest"),
          item.mark === "unknown" && phaseTimesClassName("phase-waterfall-unknown"),
        )}
        title={item.title}
        style={style}
      />
    </div>
  )
}

function ListRow(props: { readonly row: PhaseListRowView }): ReactElement {
  const { row } = props
  return (
    <div
      className={clsx(
        phaseTimesClassName("phase-time"),
        row.inner && phaseTimesClassName("phase-time-inner"),
        row.longest && phaseTimesClassName("phase-time-longest"),
        row.unknown && phaseTimesClassName("phase-time-unknown"),
      )}
      role="row"
    >
      {!row.inner && <span className={phaseTimesClassName("phase-time-mark")} />}
      <span className={phaseTimesClassName("phase-time-label")}>
        {row.label.kind === "numbered" && (
          <span className={phaseTimesClassName("phase-time-num")}>{row.label.num}</span>
        )}
        {row.label.kind === "numbered" ? row.label.name : row.label.text}
      </span>
      <span className={phaseTimesClassName("phase-time-value")}>{row.valueText}</span>
      <span className={phaseTimesClassName("phase-time-ratio")}>{row.ratioText}</span>
    </div>
  )
}
