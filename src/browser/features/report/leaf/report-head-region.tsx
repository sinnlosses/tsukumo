// 面の頭（結論・数のカードと計測条件・合図の行・フェーズごとの所要時間・変更したファイル）とお願いを、欄の Markdown を通さずに描く。
// 頭はどの部分も値から、お願いは本文の塊を包みの中に並べる。

import clsx from "clsx"
import { Fragment, type ReactElement, type RefCallback, use, useState } from "react"

import type { KeyFigureConditions } from "../../../../shared/report/report-block-comparison.ts"
import { isBlankText } from "../../../../shared/utils/blank-text.ts"
import { groupDigits } from "../../../../shared/utils/digit-group.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Button } from "../../../components/ui/button/button.tsx"
import { ArrowRightIcon } from "../../../components/ui/icon/icon.tsx"
import { Kbd } from "../../../components/ui/kbd/kbd.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { welcomeKeyOf } from "../../../domain/card-key.ts"
import { pressableOf } from "../../../domain/card-pressable.ts"
import { IRREVERSIBLE_LABEL } from "../../../domain/irreversible-label.ts"
import type { MainViewSurfaceHead } from "../../../domain/main-view/main-view-surface-shape.ts"
import type { ReportNotDoneView } from "../../../domain/report/report-not-done.ts"
import { REPORT_NOTE_KINDS } from "../../../domain/report/report-notation.ts"
import { splitConclusion } from "../../../domain/report/split-conclusion.ts"
import { useEventListener } from "../../../hooks/use-event-listener.ts"
import { isOverlayOpen } from "../../../lib/open-overlay.ts"
import { useSession } from "../../../stores/session.ts"
import type { FavorOption } from "../domain/favor-option-list.ts"
import type { ReportProofView } from "../domain/report-proof.ts"
import {
  checksClassName,
  inlineHostClassName,
  InlineMarkdown,
  NoteLabel,
  noteLeafClassNames,
  statsLeafClassNames,
  textLeafClassNames,
} from "../markdown.tsx"
import { ReplyPortContext } from "../reply-port.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { ReportHeading } from "../report-heading.tsx"
import { RegionBox, RegionChunks } from "./body-region.tsx"
import { ChangedFilesFold } from "./changed-files-fold.tsx"
import { ChecksVerdict } from "./checks-verdict.tsx"
import { CHOICE_BADGES, ChoiceBadge } from "./choice-badge.tsx"
import favorStyles from "./favor-option.module.css"
import conditionStyles from "./key-figure-condition.module.css"
import { PhaseTimes } from "./phase-time-section.tsx"
import proofStyles from "./proof-band.module.css"
import { StatCards } from "./stats-leaf.tsx"
import { WorkRecord } from "./work-record.tsx"

/** 頭の欄。結論・数のカード・合図の行・フェーズごとの所要時間・変更したファイルのどれも無ければ何も描かない。 */
export function HeadRegion(props: {
  readonly head: MainViewSurfaceHead
  /** 検証の行と節の結びつき。無ければ帯は出ない。 */
  readonly proof?: ReportProofView
  /** 欄の入れ物そのものに付ける class。 */
  readonly className?: string
}): ReactElement {
  const { lead, keyFigures, keyFigureConditions, checks, status } = props.head
  const { proof } = props
  const { phaseTimes, changedFiles } = status
  const hasStatus =
    checks.kind === "checks" || phaseTimes.kind !== "none" || changedFiles.kind !== "none"
  const hasRecord =
    lead.kind === "conclusion" &&
    (hasStatus || status.verification.kind === "checked" || !isBlankText(props.head.workDone))
  if (lead.kind === "none" && keyFigures.length === 0 && !hasStatus) {
    return <></>
  }
  return (
    <RegionBox region={{ kind: "head" }} className={props.className}>
      {lead.kind !== "none" && (
        <div
          className={
            lead.kind === "conclusion"
              ? textLeafClassNames.conclusion
              : textLeafClassNames.conclusionLead
          }
        >
          <ConclusionText text={lead.text} />
        </div>
      )}
      {keyFigures.length > 0 && (
        <>
          <div className={statsLeafClassNames.keyFigures}>
            <StatCards items={keyFigures} />
          </div>
          {keyFigureConditions !== undefined && (
            <KeyFigureConditionsLine conditions={keyFigureConditions} />
          )}
        </>
      )}
      {hasRecord && <WorkRecord head={props.head} proof={proof} />}
      {hasStatus && !hasRecord && (
        <div className={checksClassName("status")}>
          {checks.kind === "checks" && <ChecksVerdict view={checks} proof={proof} />}
          {phaseTimes.kind === "times" && <PhaseTimes view={phaseTimes} />}
          {changedFiles.kind === "files" && (
            <ChangedFilesFold
              view={changedFiles}
              {...(status.map === undefined ? {} : { map: status.map })}
            />
          )}
        </div>
      )}
    </RegionBox>
  )
}

/** お願いの欄。本文が空なら何も描かない。`id` は合図の行の印が飛ぶ先。 */
export function FavorRegion(props: {
  readonly id: string
  readonly text: string
  readonly favorRef?: RefCallback<HTMLElement>
  readonly options: readonly FavorOption[]
  /** 札を押して下書きを入れられるか。最新のやり取りの最終レポートだけ。 */
  readonly pressable: boolean
}): ReactElement {
  if (isBlankText(props.text)) {
    return <></>
  }
  const label = REPORT_NOTE_KINDS.find(([name]) => name === "note-favor")?.[1] ?? ""
  return (
    <RegionBox region={{ kind: "favor", id: props.id }} favorRef={props.favorRef}>
      <div className={clsx(noteLeafClassNames.note, noteLeafClassNames.noteFavor)}>
        <NoteLabel kindName="note-favor" label={label} />
        <RegionChunks markdown={props.text} />
        {props.options.length > 0 && (
          <FavorChoices options={props.options} pressable={props.pressable} />
        )}
      </div>
    </RegionBox>
  )
}

/** やっていないことの欄。省いたレポートは欄ごと描かず、空の並びは「無い」と1行で言う。 */
export function NotDoneRegion(props: { readonly notDone: ReportNotDoneView }): ReactElement {
  const { notDone } = props
  if (notDone.kind === "omitted") {
    return <></>
  }
  return (
    <RegionBox region={{ kind: "not-done" }}>
      <ReportHeading level="section">やっていないこと</ReportHeading>
      {notDone.items.length === 0 ? (
        <p>無い</p>
      ) : (
        <ul className={proofStyles["not-done-list"]}>
          {notDone.items.map((item, index) => (
            <li key={`${String(index)}:${item}`}>
              <InlineMarkdown text={item} />
            </li>
          ))}
        </ul>
      )}
    </RegionBox>
  )
}

function FavorChoices(props: {
  readonly options: readonly FavorOption[]
  readonly pressable: boolean
}): ReactElement {
  const slot = use(ReplyPortContext)
  const linkLost = useSession((session) => session.linkLost)
  const endedReason = useSession((session) => session.state.endedReason)
  const asking = useSession((session) => session.state.pending.length > 0)
  const [chosen, setChosen] = useState("")
  const port = props.pressable && slot.kind === "open" ? slot.port : undefined
  const pressable = pressableOf(linkLost, endedReason)

  const press = (option: FavorOption): void => {
    port?.appendDraft(option.draft)
    setChosen(option.name)
  }

  useEventListener(
    document,
    "keydown",
    (event) => {
      if (asking || isOverlayOpen()) {
        return
      }
      const key = welcomeKeyOf({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        isComposing: event.isComposing,
        target: event.target ?? undefined,
      })
      const option = key?.kind === "card" ? props.options[key.index] : undefined
      if (option === undefined) {
        return
      }
      event.preventDefault()
      press(option)
    },
    { enabled: port !== undefined && pressable.kind === "pressable" },
  )

  return (
    <div className={favorStyles["favor-options"]}>
      <ul className={favorStyles.choices} {...reportExportMark.themed}>
        {props.options.map((option, index) => (
          <li key={option.name} className={favorStyles.item}>
            {port === undefined ? (
              <div className={favorStyles.choice}>
                <ChoiceBody option={option} />
              </div>
            ) : (
              <Button
                variant="outline"
                size="body"
                pressed={chosen === option.name ? "on" : "off"}
                disabled={pressable.kind === "blocked"}
                {...(pressable.kind === "blocked" ? { title: pressable.reason } : {})}
                ariaLabel={choiceName(option)}
                disclosure={{ kind: "none" }}
                className={favorStyles["choice-button"]}
                onClick={() => {
                  press(option)
                }}
              >
                <ChoiceBody option={option} footNumber={index + 1} />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 札の読み上げ名。`Button` は部品の中の字を集められないので、`ChoiceBody` の見える字と同じ順に並べて渡す。 */
function choiceName(option: FavorOption): string {
  return [
    option.name,
    option.recommended === true ? CHOICE_BADGES.recommend.label : "",
    option.irreversible === true ? IRREVERSIBLE_LABEL : "",
    option.result ?? "",
  ]
    .filter((part) => part !== "")
    .join(" ")
}

/** `footNumber` は押せる札の足に出す、押す数字キー。 */
function ChoiceBody(props: {
  readonly option: FavorOption
  readonly footNumber?: number
}): ReactElement {
  const { option } = props
  return (
    <span className={favorStyles["choice-body"]}>
      <span className={favorStyles["choice-text"]}>
        <span className={favorStyles.name}>
          {option.name}
          {option.recommended === true && <ChoiceBadge choice="recommend" />}
          {option.irreversible === true && (
            <Badge tone="ng" className="">
              {IRREVERSIBLE_LABEL}
            </Badge>
          )}
        </span>
        {option.result !== undefined && option.result !== "" && (
          <span className={favorStyles.result}>{option.result}</span>
        )}
      </span>
      {props.footNumber !== undefined && (
        <span className={favorStyles["choice-foot"]} {...reportExportMark.drop}>
          <span className={favorStyles["choice-key"]}>
            <Kbd keys={String(props.footNumber)} />
          </span>
          <ArrowRightIcon />
        </span>
      )}
    </span>
  )
}

/** 数のカードの直下の計測条件の1行。ラベルに続けて回数・対象・手段・時刻（あるときだけ）を中黒でつなぐ。 */
function KeyFigureConditionsLine(props: {
  readonly conditions: KeyFigureConditions
}): ReactElement {
  const { runs, subject, method, at } = props.conditions
  const items = [
    `${groupDigits(String(runs))} 回`,
    subject,
    method,
    ...(at === undefined ? [] : [at]),
  ]
  return (
    <div className={conditionStyles["conditions"]}>
      <Text
        element="span"
        size="secondary"
        tone="ink-quiet"
        weight="normal"
        className={conditionStyles["text"]}
      >
        計測条件
      </Text>
      <Text
        element="span"
        size="secondary"
        tone="ink-soft"
        weight="normal"
        className={conditionStyles["text"]}
      >
        {items.map((item, index) => (
          <Fragment key={`${String(index)}:${item}`}>
            {index > 0 && (
              <Text element="span" size="inherit" tone="ink-quiet" weight="inherit" className="">
                ・
              </Text>
            )}
            <span className={clsx(conditionStyles["item"], inlineHostClassName)}>
              <InlineMarkdown text={item} />
            </span>
          </Fragment>
        ))}
      </Text>
    </div>
  )
}

/** 結論の文。`task` の有無によらず、1文目を大きく、2文目以降を控えめに描く（本文の文字列は割る前と同じ）。 */
function ConclusionText(props: { readonly text: string }): ReactElement {
  const { first, rest } = splitConclusion(props.text)
  return (
    <p>
      <span className={textLeafClassNames.conclusionFirst}>
        <InlineMarkdown text={first} />
      </span>
      {rest !== "" && (
        <span className={textLeafClassNames.conclusionRest}>
          <InlineMarkdown text={rest} />
        </span>
      )}
    </p>
  )
}
