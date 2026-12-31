// 部品の一覧（`a2ui` の版）のレポート本文を、`@a2ui/react` の面とカタログの React 実装で描く。
//
// 自作の部品の子（`Report.children`・`Section.children`）は、カタログ文書が部品の参照として印を付けていないので `buildChild` で解けない。
// `buildChild` を使わず、根の `Report` の実装が一覧をたどって節・内容部品・配置の部品を描く。
// 部品ごとに挟まる `display: contents` の入れ物（`a2ui-react-<部品名>`）を根の1枚だけにし、欄と塊の入れ子を既定の描画と同じにする。
// 面の最初の描画は読み込み中の札なので、演出の根は `Report` の実装の中に置く（マウントした時点で本文が揃う）。

import {
  A2uiSurface,
  createComponentImplementation,
  type ReactComponentImplementation,
} from "@a2ui/react/v0_9"
import { Catalog, MessageProcessor } from "@a2ui/web_core/v0_9"
import clsx from "clsx"
import { type ReactElement, use, useId, useState } from "react"

import type { A2uiReportComponent } from "../../../shared/report/a2ui-report-catalog.ts"
import {
  A2UI_ROOT_ID,
  type A2uiReportPart,
  a2uiLeafIds,
  a2uiPartsById,
  a2uiSlideRuns,
} from "../../../shared/report/a2ui-report-outline.ts"
import { Divider } from "../../components/ui/divider/divider.tsx"
import { FirstNoteList } from "../../components/ui/first-note-list/first-note-list.tsx"
import { TabList } from "../../components/ui/tab-list/tab-list.tsx"
import type { MainViewSurfaceLeafRegion } from "../../domain/main-view/main-view-surface-shape.ts"
import { useExternalSync } from "../../hooks/use-external-sync.ts"
import { useFirstNoteList } from "../../stores/first-note-seen.ts"
import {
  ReportContext,
  runSlots,
  sectionHeadingOf,
  sectionSlots,
  useReport,
} from "./a2ui-report-context.ts"
import { FailedReport } from "./a2ui-surface-failed.tsx"
import {
  type A2uiReportProps,
  addMissingComponents,
  renderOrderIdsOf,
  type ReportSurface,
  SURFACE_ID,
} from "./a2ui-surface-model.ts"
import { loadReportCatalogApis } from "./domain/a2ui-catalog-load.ts"
import { filterBadges, hasBoundChoicePicker, isSortableTable } from "./domain/a2ui-table-view.ts"
import { openedSlideId } from "./domain/opened-slide.ts"
import { beforeAfterPairIdsInOrder, type PairView, pairSwitchLabels } from "./domain/pair-view.ts"
import { isPlainHeadingText } from "./domain/plain-heading.ts"
import {
  reportProofLayout,
  reportProofView,
  type ReportSectionProof,
} from "./domain/report-proof.ts"
import { useGridColumnCount } from "./hooks/use-grid-column-count.ts"
import { ChoicePicker, InteractiveTable } from "./leaf/a2ui-interactive-view.tsx"
import { RegionBox, RegionChunks, ReportFrame } from "./leaf/body-region.tsx"
import { ChartTermLinkScope, chartLinkInputsOf } from "./leaf/chart-term-link.tsx"
import { CitationList, CitationScope, reportCitationTable } from "./leaf/citation-list.tsx"
import { directLeafElement } from "./leaf/direct-leaf-view.tsx"
import { FavorFollowUp } from "./leaf/favor-follow-up.tsx"
import { OpenedTaskMark } from "./leaf/opened-task-mark.tsx"
import { PairViewContext } from "./leaf/pair-view-context.ts"
import { isKnobId, liveLeafElement, useReevaluatedLeaves } from "./leaf/parameter-knob.tsx"
import { PendingHeading, PendingPart } from "./leaf/pending-part.tsx"
import { SectionProof } from "./leaf/proof-band.tsx"
import { HeadRegion, NotDoneRegion } from "./leaf/report-head-region.tsx"
import {
  reportTermNoteTable,
  TermNoteLeafScope,
  TermNoteList,
  TermNoteScope,
} from "./leaf/term-note-scope.tsx"
import { arrangedBlockClassNames } from "./markdown.tsx"
import { OpenedFoldIdContext, StartsOpenContext } from "./renderer/opened-fold-context.ts"
import { ReportFold } from "./renderer/report-fold.tsx"
import notationStyles from "./renderer/report-notation.module.css"
import { reportExportMark } from "./report-export-copy.ts"
import { ReportHeading } from "./report-heading.tsx"

/**
 * 本文1つぶんの面。面は本文ごとに1つで、最初の一覧で作る。
 * 草稿のように一覧があとから伸びたら、まだ面に無い部品だけを足す（面は作り直さない）。
 */
export function A2uiReport(props: A2uiReportProps): ReactElement {
  const [surface] = useState(() => reportSurfaceOf(props.view.components))
  const parts = a2uiPartsById(props.view.components)
  const { components } = props.view
  const dataModel = surface.kind === "surface" ? surface.surface.dataModel : undefined
  const leaves = useReevaluatedLeaves(dataModel, props.view.written)
  useExternalSync(() => {
    if (surface.kind === "surface") {
      addMissingComponents(surface, components)
    }
  }, [surface, components])
  const [pairView, setPairView] = useState<PairView>("side")
  const pairIds = beforeAfterPairIdsInOrder(renderOrderIdsOf(props.view), parts)
  if (surface.kind === "failed") {
    return <FailedReport {...props} error={surface.error} />
  }
  return (
    <ReportContext value={{ ...props, parts, dataModel: surface.surface.dataModel, leaves }}>
      <PairViewContext
        value={{
          view: pairView,
          setView: setPairView,
          ...(pairIds[0] === undefined ? {} : { ownerId: pairIds[0] }),
          labels: pairSwitchLabels(parts),
        }}
      >
        <A2uiSurface surface={surface.surface} />
      </PairViewContext>
    </ReportContext>
  )
}

/** 部品名 → React 実装。どれも ID で一覧を引いて描く（`buildChild` は使わない）。 */
const REPORT_CATALOG = reportCatalog()

function reportCatalog(): Catalog<ReactComponentImplementation> {
  const apis = loadReportCatalogApis()
  const implementations = [...apis.components.values()].map((api) =>
    api.name === "Report"
      ? createComponentImplementation(api, () => <ReportRoot />)
      : createComponentImplementation(api, ({ context }) => (
          <PartView id={context.componentModel.id} />
        )),
  )
  return new Catalog(apis.id, "v0.9", implementations, [])
}

/** 一覧から面を作る。拒まれたら `failed`。 */
function reportSurfaceOf(components: readonly A2uiReportComponent[]): ReportSurface {
  const processor = new MessageProcessor<ReactComponentImplementation>([REPORT_CATALOG])
  try {
    processor.processMessages([
      { version: "v0.9", createSurface: { surfaceId: SURFACE_ID, catalogId: REPORT_CATALOG.id } },
      { version: "v0.9", updateComponents: { surfaceId: SURFACE_ID, components: [...components] } },
    ])
  } catch (error) {
    return { kind: "failed", error }
  }
  const surface = processor.model.surfacesMap.get(SURFACE_ID)
  return surface === undefined
    ? { kind: "failed", error: new Error("surface-missing") }
    : { kind: "surface", processor, surface }
}

/**
 * 根の `Report` の実装。既定の描画と同じ根と欄の並びを描く。
 * 頭の順に、図・本文の節・振り返り・お願いを並べる。
 * 本文の節は部品の木から、図と振り返りは面の値の塊の並び（`figure`・`retrospective`）から描く。
 * 頭とお願いは面の値から直接描き、欄の Markdown を読まない。
 */
function ReportRoot(): ReactElement {
  const report = useReport()
  const { view } = report
  const slots = sectionSlots(report)
  // 1つのやり取りに `report` が複数回並ぶので、`turnId` は行き先の `id` の前置きに使えない。
  const proofIdPrefix = useId()
  const proof = reportProofView(
    view.head.checks,
    slots.flatMap((slot) => (slot.kind === "drawn" ? [slot.componentId] : [])),
    {
      idPrefix: `report-proof-${proofIdPrefix}`,
      layout: reportProofLayout(slots.map((slot) => report.parts.get(slot.componentId)?.component)),
    },
  )
  // 説明する「記録あり」の印は、照らせた行が1つ以上あるときだけ画面に出る。
  const hasRecordedRow =
    view.head.checks.kind === "checks" &&
    [...view.head.checks.problems, ...view.head.checks.passed].some((row) => row.recorded)
  const firstNotes = useFirstNoteList(hasRecordedRow ? (["report-terms"] as const) : [])
  const citations = reportCitationTable(view.components, report.turnId)
  const termNotes = reportTermNoteTable(view.components, report.turnId)
  const openedSlide =
    report.openedTaskId === undefined
      ? undefined
      : openedSlideId(
          report.parts,
          slots.map((slot) => slot.componentId),
          report.openedTaskId,
        )
  const isSlide = (slot?: (typeof slots)[number]): boolean =>
    slot !== undefined && report.parts.get(slot.componentId)?.component === "Slide"
  return (
    <CitationScope table={citations}>
      <TermNoteScope table={termNotes}>
        <ReportFrame
          reveal={report.reveal}
          className={report.className}
          revealClassName={report.revealClassName}
          blockClassName={report.blockClassName}
        >
          <HeadRegion
            head={view.head}
            proof={proof}
            className={
              view.figure.kind !== "leaves" && isSlide(slots[0])
                ? notationStyles["report-head-before-slide"]
                : undefined
            }
          />
          {view.figure.kind === "leaves" && (
            <RegionBox region={{ kind: "section", id: view.figure.regionId }}>
              <LeafRegionContent region={view.figure} />
            </RegionBox>
          )}
          {/* `key` は根の子の ID。骨組みの欄が内容部品の届いた欄に替わっても、欄と見出しを作り直さない。 */}
          {slots.map((slot) => (
            <RegionBox
              key={slot.componentId}
              region={
                slot.kind === "pending"
                  ? { kind: "pending" }
                  : { kind: "section", id: slot.regionId }
              }
              className={
                isSlide(slot)
                  ? clsx(
                      notationStyles["report-slide"],
                      slot.componentId === openedSlide && notationStyles["report-slide-pointed"],
                    )
                  : undefined
              }
            >
              <SectionContent
                id={slot.componentId}
                proof={
                  proof.kind === "band"
                    ? proof.sections.find((entry) => entry.sectionId === slot.componentId)
                    : undefined
                }
              />
              {slot.componentId === openedSlide && <OpenedTaskMark />}
            </RegionBox>
          ))}
          <CitationList table={citations} />
          <TermNoteList table={termNotes} />
          <NotDoneRegion notDone={view.head.notDone} />
          {view.retrospective.kind === "leaves" && (
            <RegionBox region={{ kind: "retrospective" }}>
              <LeafRegionContent region={view.retrospective} />
            </RegionBox>
          )}
          <FavorFollowUp
            favor={view.favor}
            components={view.components}
            favorRef={report.favorRef}
            pressable={report.favorPressable}
          />
          {firstNotes.notes.length > 0 && (
            <div {...reportExportMark.drop} className={notationStyles["report-export-drop"]}>
              <FirstNoteList {...firstNotes} />
            </div>
          )}
        </ReportFrame>
      </TermNoteScope>
    </CitationScope>
  )
}

/** 図か振り返りの欄の中身。見出しは節と同じ手で描き、塊は並びの順に、内容部品は面の内容部品の実装、内容部品に由来しない塊は Markdown で描く。 */
function LeafRegionContent(props: {
  readonly region: Extract<MainViewSurfaceLeafRegion, { readonly kind: "leaves" }>
}): ReactElement {
  const { heading, headingText, entries } = props.region
  const drawnDirectly = heading !== "" && isPlainHeadingText(headingText)
  return (
    <>
      {drawnDirectly && <ReportHeading level="section">{headingText}</ReportHeading>}
      {!drawnDirectly && heading !== "" && <RegionChunks markdown={heading} />}
      {entries.map((entry) =>
        entry.kind === "leaf" ? (
          <PartBody key={`leaf-${entry.id}`} id={entry.id} />
        ) : (
          <RegionChunks key={`text-${entry.markdown}`} markdown={entry.markdown} />
        ),
      )}
    </>
  )
}

/**
 * 根の子1つが写った節の中身。`Section` なら見出しと子、`Slide` なら {@link SlideContent}、それ以外はその部品を見出し無しで描く。
 * 草稿でまだ届いていない根の子（次に届く見込みのもの）は、見出しの骨組みを置く（中身の骨組みは `PartRun` が置く）。
 * `proof` はこの節に結ばれた検証の帯。
 */
function SectionContent(props: {
  readonly id: string
  readonly proof?: ReportSectionProof
}): ReactElement {
  const report = useReport()
  const part = report.parts.get(props.id)
  if (part?.component === "Slide") {
    return <SlideContent slide={part} proof={props.proof} />
  }
  const heading = sectionHeadingOf(report, props.id)
  const drawnDirectly = heading.line !== "" && isPlainHeadingText(heading.text)
  const ids = part?.component === "Section" ? part.children : [props.id]
  return (
    <>
      {part === undefined && <PendingHeading blink={report.pending?.blink === true} />}
      {drawnDirectly && <ReportHeading level="section">{heading.text}</ReportHeading>}
      <ChartTermLinkScope charts={chartLinkInputsOf(ids, report.parts, report.leaves)}>
        <PartRun lead={drawnDirectly ? "" : heading.line} ids={ids} />
      </ChartTermLinkScope>
      {props.proof !== undefined && <SectionProof section={props.proof} />}
    </>
  )
}

/** スライド1枚の中身。草稿で畳む並びを待つ骨組みは、閉じた畳みに隠れないよう畳みの直後に置く。 */
function SlideContent(props: {
  readonly slide: A2uiReportPart<"Slide">
  readonly proof?: ReportSectionProof
}): ReactElement {
  const report = useReport()
  const heading = sectionHeadingOf(report, props.slide.id)
  const drawnDirectly = heading.line !== "" && isPlainHeadingText(heading.text)
  const runs = a2uiSlideRuns(props.slide)
  const folded = runSlots(runs.folded, report)
  const foldedIds = folded.flatMap((slot) => (slot.kind === "part" ? [slot.id] : []))
  return (
    <ChartTermLinkScope charts={chartLinkInputsOf([props.slide.id], report.parts, report.leaves)}>
      {drawnDirectly && <ReportHeading level="section">{heading.text}</ReportHeading>}
      <PartRun lead={drawnDirectly ? "" : heading.line} ids={runs.shown} />
      {props.proof !== undefined && <SectionProof section={props.proof} />}
      {foldedIds.length > 0 && (
        <ReportFold trigger={SLIDE_FOLD_TRIGGER} defaultOpen={false}>
          <OpenedFoldIdContext value={firstFoldId(foldedIds, report.parts)}>
            {foldedIds.map((id) => (
              <PartBody key={`part:${id}`} id={id} />
            ))}
          </OpenedFoldIdContext>
        </ReportFold>
      )}
      {folded.some((slot) => slot.kind === "pending") && (
        <PendingPart blink={report.pending?.blink === true} next={report.pending?.next ?? ""} />
      )}
    </ChartTermLinkScope>
  )
}

const SLIDE_FOLD_TRIGGER = "詳しく"

/** 並びの先の内容部品のうち、`fold` を持つ最初の1つの ID。 */
function firstFoldId(
  ids: readonly string[],
  parts: ReadonlyMap<string, A2uiReportComponent>,
): string | undefined {
  return a2uiLeafIds(ids, parts).find((id) => {
    const part = parts.get(id)
    return part !== undefined && "fold" in part && part.fold.trim() !== ""
  })
}

/**
 * ID の並びを描く。`lead`（見出しの行）は欄の描画と同じ手で先頭に描く。
 * 入れ子の `Section` は中の子を同じ並びに開く。草稿で次に届く見込みの部品の場所には骨組みを置く。
 */
function PartRun(props: { readonly lead: string; readonly ids: readonly string[] }): ReactElement {
  const report = useReport()
  return (
    <>
      {props.lead !== "" && <RegionChunks markdown={props.lead} />}
      {runSlots(props.ids, report).map((slot) =>
        slot.kind === "part" ? (
          <PartBody key={`part:${slot.id}`} id={slot.id} />
        ) : (
          <PendingPart
            key="pending"
            blink={report.pending?.blink === true}
            next={report.pending?.next ?? ""}
          />
        ),
      )}
    </>
  )
}

/** 並べ替えか絞り込みを受ける `Table`。使わない `Table` は欄の Markdown のまま描く。 */
function isInteractiveTable(part: A2uiReportComponent): part is A2uiReportPart<"Table"> {
  return part.component === "Table" && (isSortableTable(part) || part.filterable === true)
}

function PartView(props: { readonly id: string }): ReactElement {
  const report = useReport()
  const part = report.parts.get(props.id)
  if (part === undefined || part.id === A2UI_ROOT_ID) {
    return <></>
  }
  if (part.component === "Section" || part.component === "Slide") {
    return <SectionContent id={props.id} />
  }
  return <PartBody id={props.id} />
}

/** `Markdown` の内容部品は書き手の Markdown を欄と同じ描画に通し、ほかの部品は配置の部品か直接描く内容部品として描く。 */
function PartBody(props: { readonly id: string }): ReactElement {
  const report = useReport()
  const openedFoldId = use(OpenedFoldIdContext)
  return (
    <StartsOpenContext value={openedFoldId === props.id}>
      {report.parts.get(props.id)?.component === "Markdown" ? (
        <RegionChunks markdown={report.view.markdownLeaves[props.id] ?? ""} />
      ) : (
        <LayoutPart id={props.id} />
      )}
    </StartsOpenContext>
  )
}

/**
 * 配置の部品。`Row` は旧い `row` と、`Card` は旧い `panel` と同じ class を使い、`Column` は子を順に積み、`Grid` は器の幅で段に折り返す。
 * `Tabs` は題の並びと選んだ子1つ。`Divider` は `ui/` の罫。操作できる `Table` と `ChoicePicker` は別のファイルの `InteractiveTable`・`ChoicePicker`。
 */
function LayoutPart(props: { readonly id: string }): ReactElement {
  const report = useReport()
  const part = report.parts.get(props.id)
  const live = liveLeafElement(report, props.id)
  if (live !== undefined) {
    return live
  }
  switch (part?.component) {
    case "Row":
      return (
        <div className={arrangedBlockClassNames.row} data-part-row="">
          {part.children.map((child) => (
            <RowCell key={child} id={child} />
          ))}
        </div>
      )
    case "Column":
      return (
        <div>
          <PartRun lead="" ids={part.children} />
        </div>
      )
    case "Grid":
      return <GridPart ids={part.children} />
    case "Card":
      return (
        <div className={arrangedBlockClassNames.panel}>
          <PartRun lead="" ids={[part.child]} />
        </div>
      )
    case "Tabs":
      return <TabsPart tabs={part.tabs} />
    case "Divider":
      return (
        <Divider
          tone="soft"
          orientation={part.axis === "vertical" ? "vertical" : "horizontal"}
          className=""
        />
      )
    case "ChoicePicker":
      return <ChoicePicker dataModel={report.dataModel} part={part} />
    default: {
      if (part !== undefined && isInteractiveTable(part)) {
        return (
          <TermNoteLeafScope leafId={part.id}>
            <InteractiveTable
              dataModel={report.dataModel}
              part={part}
              value={report.view.leafValues[part.id]}
              badges={
                hasBoundChoicePicker(report.parts.values(), part.id) ? [] : filterBadges(part)
              }
            />
          </TermNoteLeafScope>
        )
      }
      if (part === undefined) {
        return <></>
      }
      const leaf = directLeafElement({
        part: report.leaves[part.id]?.component ?? part,
        value: report.view.leafValues[part.id],
        imageSource: report.view.imageSource,
      })
      return leaf === undefined ? (
        <></>
      ) : (
        <TermNoteLeafScope leafId={part.id}>{leaf}</TermNoteLeafScope>
      )
    }
  }
}

/**
 * 器の幅で段に折り返す格子。
 * 子につまみと図の両方があれば、つまみを上の格子へ分け、残り（図と値）を下の格子に 2 列までで並べる。
 */
function GridPart(props: { readonly ids: readonly string[] }): ReactElement {
  const report = useReport()
  const knobs = props.ids.filter((id) => isKnobId(report.view.written, id))
  const tunesChart =
    knobs.length > 0 && props.ids.some((id) => report.parts.get(id)?.component === "Chart")
  if (!tunesChart) {
    return <GridCells ids={props.ids} maxColumns={props.ids.length} />
  }
  const tuned = props.ids.filter((id) => !knobs.includes(id))
  return (
    <>
      <GridCells ids={knobs} maxColumns={knobs.length} />
      <GridCells ids={tuned} maxColumns={TUNED_MAX_COLUMNS} />
    </>
  )
}

/** つまみの下で図と値を並べる列の上限。図が紙の幅の半分より狭くならない数。 */
const TUNED_MAX_COLUMNS = 2

/** 格子1つ。セルは `Row` のセルと同じく器にする。 */
function GridCells(props: {
  readonly ids: readonly string[]
  readonly maxColumns: number
}): ReactElement {
  const [gridRef, columns] = useGridColumnCount(props.ids.length, props.maxColumns)
  return (
    <div
      ref={gridRef}
      className={arrangedBlockClassNames.grid}
      data-part-grid=""
      style={{ "--report-grid-columns": columns }}
    >
      {props.ids.map((child) => (
        <RowCell key={child} id={child} />
      ))}
    </div>
  )
}

/** `Row` と `Grid` の子1つ。 */
function RowCell(props: { readonly id: string }): ReactElement {
  return (
    <div className={arrangedBlockClassNames.rowCell}>
      <PartRun lead="" ids={[props.id]} />
    </div>
  )
}

function TabsPart(props: {
  readonly tabs: Extract<A2uiReportComponent, { readonly component: "Tabs" }>["tabs"]
}): ReactElement {
  const report = useReport()
  const [selected, setSelected] = useState(0)
  const current = props.tabs[selected] ?? props.tabs[0]
  const currentTitle = current?.title ?? ""
  const baseId = useId()
  const panelId = `${baseId}-panel`
  return (
    <div>
      <div {...reportExportMark.value(currentTitle)}>
        <TabList
          label="タブ"
          value={String(selected)}
          panelId={panelId}
          wraps
          tabs={props.tabs.map((tab, index) => ({
            value: String(index),
            label: tab.title,
            id: `${baseId}-tab-${index}`,
            ...(index !== selected && report.pending?.nextTab === tab.child
              ? {
                  endContent: (
                    <span aria-hidden="true" data-report-pending="tab">
                      …
                    </span>
                  ),
                }
              : {}),
          }))}
          onChange={(next) => {
            setSelected(Number(next))
          }}
        />
      </div>
      <div id={panelId} role="tabpanel" aria-labelledby={`${baseId}-tab-${selected}`}>
        {current !== undefined && <PartRun lead="" ids={[current.child]} />}
      </div>
    </div>
  )
}
