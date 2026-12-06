// 説明の枠の、兆候のレイヤーの項目。図のビューが運ぶ件数と根拠をそのまま出し、数え直さない。

import type { ReactElement } from "react"

import type { MapSign } from "../../../../shared/architecture-map/architecture-map.ts"
import type { MapView, MapViewBox } from "../../../../shared/architecture-map/map-view.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { localTimeZoneId, zonedDateTime } from "../../../utils/clock.ts"
import { useArchitectureMapSelection } from "../architecture-map-selection.ts"
import { remedyLabelOf, signKindLabelOf } from "../domain/map-sign-label.ts"
import styles from "./map-layer-description.module.css"
import { Rows, Section } from "./map-layer-description.tsx"
import { AcknowledgedSigns, kindNameOf, SignTrend } from "./map-sign-acknowledged.tsx"

const SHALLOW_NOTE = "浅い履歴で数えた件数"

export function BoxSign(props: { readonly box: MapViewBox; readonly view: MapView }): ReactElement {
  const { box, view } = props
  const count = box.signCount
  const acknowledged = box.acknowledged ?? []
  const kinds = [...Object.keys(count?.byKind ?? {}), ...acknowledged.map(kindNameOf)]
  const extra = (
    <>
      {acknowledged.length > 0 && <AcknowledgedSigns acknowledged={acknowledged} />}
      {view.measures?.trend !== undefined && (
        <SignTrend trend={view.measures.trend} kinds={kinds} />
      )}
    </>
  )
  if (count === undefined || count.total === 0) {
    return (
      <>
        <Section label="兆候">このモジュールに兆候は無い</Section>
        {extra}
      </>
    )
  }
  const signs = box.signs
  return (
    <>
      <Section label={`兆候 ${String(count.total)}件`} action={<AskSignButton box={box} />}>
        <MeasureNotes measures={view.measures} />
        {signs === undefined && (
          <>
            <KindCounts byKind={count.byKind} />
            <span>中のモジュールを選ぶと、根拠と対処が出る</span>
          </>
        )}
      </Section>
      {signs !== undefined &&
        groupsOf(signs).map((group) => (
          <Section
            key={group.key}
            label={`${signKindLabelOf(group.key)} ${String(group.signs.length)}件`}
          >
            <Rows>
              {group.signs.map((sign, index) => (
                <li key={`${sign.boxes.join(",")}:${String(index)}`} className={styles["row"]}>
                  <span>{evidenceOf(sign, box.id)}</span>
                </li>
              ))}
              <li className={styles["row"]}>
                <span>対処</span>
                <span>{remediesOf(group.signs).map(remedyLabelOf).join("・")}</span>
              </li>
            </Rows>
          </Section>
        ))}
      {extra}
    </>
  )
}

export function RepositorySign(props: { readonly overview: MapView }): ReactElement {
  const byKind = props.overview.measures?.signCountByKind ?? {}
  const trend = props.overview.measures?.trend
  const trendSection = trend !== undefined && (
    <SignTrend trend={trend} kinds={trend.map((entry) => entry.kind)} />
  )
  if (Object.keys(byKind).length === 0) {
    return (
      <>
        <Section label="兆候">
          <span>兆候は 0件</span>
          <MeasureNotes measures={props.overview.measures} />
        </Section>
        {trendSection}
      </>
    )
  }
  return (
    <>
      <Section label="兆候">
        <MeasureNotes measures={props.overview.measures} />
        <KindCounts byKind={byKind} />
      </Section>
      {trendSection}
    </>
  )
}

function AskSignButton(props: { readonly box: MapViewBox }): ReactElement {
  const askSign = useArchitectureMapSelection((state) => state.askSign)
  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      ariaLabel={`${props.box.title}の兆候について聞く`}
      disclosure={{ kind: "none" }}
      className=""
      onClick={() => {
        askSign(props.box)
      }}
    >
      兆候について聞く
    </Button>
  )
}

/** 件数の数え方の添え書き。履歴の浅さと成果の記録の始まりは別の添え書きで出す。 */
function MeasureNotes(props: { readonly measures: MapView["measures"] }): ReactElement {
  const { measures } = props
  return (
    <>
      {measures?.complete === false && <span>{SHALLOW_NOTE}</span>}
      {measures?.outcomeSince !== undefined && (
        <span>{`成果の件数は ${sinceLabelOf(measures.outcomeSince)} からの記録で数えた`}</span>
      )}
    </>
  )
}

function sinceLabelOf(since: string): string {
  const at = zonedDateTime(Temporal.Instant.from(since).epochMilliseconds, localTimeZoneId())
  return `${String(at.month)}/${String(at.day)}`
}

function KindCounts(props: { readonly byKind: Readonly<Record<string, number>> }): ReactElement {
  return (
    <Rows>
      {Object.entries(props.byKind).map(([kind, n]) => (
        <li key={kind} className={styles["row"]}>
          <span>{signKindLabelOf(kind)}</span>
          <span>{`${String(n)}件`}</span>
        </li>
      ))}
    </Rows>
  )
}

type SignGroup = { readonly key: string; readonly signs: readonly MapSign[] }

/** 種類ごとに、運ばれた順のまま束ねる。 */
function groupsOf(signs: readonly MapSign[]): readonly SignGroup[] {
  const groups = new Map<string, MapSign[]>()
  for (const sign of signs) {
    const key = sign.kind === "unknown" ? sign.name : sign.kind
    groups.set(key, [...(groups.get(key) ?? []), sign])
  }
  return [...groups].map(([key, grouped]) => ({ key, signs: grouped }))
}

function remediesOf(signs: readonly MapSign[]): readonly string[] {
  return [...new Set(signs.flatMap((sign) => sign.remedies))]
}

function evidenceOf(sign: MapSign, boxId: string): string {
  switch (sign.kind) {
    case "cycle":
      return `${sign.boxes.join("・")}　${String(sign.commits)} commits`
    case "hidden-coupling":
      return `${sign.boxes.filter((id) => id !== boxId).join("・")}　一緒に ${String(sign.coChanges)}回`
    case "unstable-base":
      return `依存される ${String(sign.dependents)}件　${String(sign.commits)} commits`
    case "reason-gap":
      return `${String(sign.commits)} commits`
    case "outcome":
      return `${String(sign.tasks)} 件中 ${String(sign.reworked)} 件がやり直し`
    case "unknown":
      return sign.name
  }
}
