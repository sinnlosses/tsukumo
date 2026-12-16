// サイドバーの下端の帯の詳しい面の中で、コンテキストのカードの下に5時間枠・7日間枠・モデルごとの7日間枠の使用状況を出す札。
// 取り直すのは開いたとき・ターンが終わるたび・右上の ↻ を押したとき・「該当しない」が返った間の列（`usePlanUsage`）。
//
// 取れなかったとき（`unavailable`）は ↻ で取り直せる一言に置き換わり、枠の行の代わりに1行の高さを保つ。
//
// 取得中に前の値があれば、枠の行を薄く残したまま「取得中…」を出す（`fetching` が `true` のとき）。
//
// 取り直しのあいだは札に `aria-busy` を立てる。

import clsx from "clsx"
import { CircleX, TriangleAlert } from "lucide-react"
import type { ReactElement } from "react"

import { useNowWhile } from "../../../../stores/clock.ts"
import { dayAwareClockTime } from "../../../../utils/clock.ts"
import { Button } from "../../../ui/button/button.tsx"
import { RefreshIcon } from "../../../ui/icon/icon.tsx"
import {
  isPlanWindowWarn,
  modelWindowsOf,
  windowsOf,
  type PlanUsageState,
  type WindowDisplay,
} from "../domain/plan-window.ts"
import { modelMeterId, type UsageMeterId } from "../domain/usage-meter-id.ts"
import type { UsePlanUsageResult } from "../hooks/use-plan-usage.ts"
import styles from "./plan-usage-row.module.css"

const ROW_LABEL = "プラン使用量"
const FETCHING_TEXT = "取得中…"
const TIME_PLACEHOLDER = "—"
const UNAVAILABLE_TEXT = "プラン使用量を取れませんでした。↻ で取り直せます"
const HIBERNATING_TEXT = "休止中。依頼を送ると取り直す"

export function PlanUsageRow(props: {
  readonly planUsage: UsePlanUsageResult
  readonly currentMeter?: UsageMeterId
}): ReactElement {
  const { state, fetching, retry } = props.planUsage
  const now = useNowWhile(true)
  const windows = windowsOf(state)

  return (
    <div className={styles["plan-usage-row"]} aria-busy={fetching ? "true" : undefined}>
      <div className={styles["plan-usage-row-header"]}>
        <span className={styles["plan-usage-row-label"]}>{ROW_LABEL}</span>
        <span className={styles["plan-usage-row-spacer"]} aria-hidden="true" />
        <span
          className={clsx(
            styles["plan-usage-row-status"],
            fetching && styles["plan-usage-row-status-fetching"],
          )}
        >
          {headerText(state, fetching, now)}
        </span>
        <Button
          variant="ghost"
          size="action"
          pressed="none"
          disabled={fetching || state.kind === "hibernating"}
          ariaLabel="プラン使用量を取り直す"
          disclosure={{ kind: "none" }}
          title="取り直す"
          className={styles["plan-usage-row-refresh"]}
          onClick={retry}
        >
          <span className={clsx(fetching && styles["plan-usage-row-refresh-spinning"])}>
            <RefreshIcon />
          </span>
        </Button>
      </div>
      {windows === undefined ? (
        <PlanUsageNote hibernating={state.kind === "hibernating"} />
      ) : (
        <div
          className={clsx(fetching && state.kind === "ready" && styles["plan-usage-row-dimmed"])}
        >
          <PlanUsageWindowRow
            label="5時間"
            window={windows.fiveHour}
            resetLabel={resetText(windows.fiveHour, state, now)}
            current={props.currentMeter === "five-hour"}
          />
          <PlanUsageWindowRow
            label="7日"
            window={windows.sevenDay}
            resetLabel={resetText(windows.sevenDay, state, now)}
            current={props.currentMeter === "seven-day"}
          />
          {modelWindowsOf(state).map((window) => (
            <PlanUsageWindowRow
              key={window.name}
              label={window.name}
              window={window}
              resetLabel={resetText(window, state, now)}
              current={props.currentMeter === modelMeterId(window.name)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** 取れないときの一言（5時間・7日の枠の行と同じ高さぶんの1行）。 */
function PlanUsageNote(props: { readonly hibernating: boolean }): ReactElement {
  if (props.hibernating) {
    return (
      <div className={styles["plan-usage-row-note"]}>
        <span>{HIBERNATING_TEXT}</span>
      </div>
    )
  }
  return (
    <div className={styles["plan-usage-row-note"]}>
      <span className={styles["plan-usage-row-note-icon"]} aria-hidden="true">
        <CircleX size={12} strokeWidth={2.2} />
      </span>
      <span>{UNAVAILABLE_TEXT}</span>
    </div>
  )
}

/**
 * 1つの枠の行（ラベル・棒・割合・戻る時刻）。
 * 狭いサイドバー（280px 未満）は棒を畳む（`plan-usage-row.module.css` の `@container`）。
 */
function PlanUsageWindowRow(props: {
  readonly label: string
  readonly window: WindowDisplay
  readonly resetLabel: string
  readonly current: boolean
}): ReactElement {
  const warn = isPlanWindowWarn(props.window)
  return (
    <div
      className={styles["plan-usage-window-row"]}
      aria-current={props.current ? "true" : undefined}
    >
      <span className={styles["plan-usage-window-label"]}>{props.label}</span>
      <span className={styles["plan-usage-window-bar"]} aria-hidden="true">
        <span
          className={clsx(
            styles["plan-usage-window-bar-fill"],
            warn && styles["plan-usage-window-bar-fill-warn"],
          )}
          style={{ width: `${String(Math.min(props.window.utilization ?? 0, 100))}%` }}
        />
      </span>
      <span
        className={clsx(
          styles["plan-usage-window-percentage"],
          warn && styles["plan-usage-window-percentage-warn"],
        )}
      >
        {warn && (
          <span aria-hidden="true">
            <TriangleAlert size={11} strokeWidth={2.4} />
          </span>
        )}
        {percentageText(props.window)}
      </span>
      <span className={styles["plan-usage-window-reset"]}>{props.resetLabel}</span>
    </div>
  )
}

/** 見出しの右に出す時刻・状態の字。 */
function headerText(state: PlanUsageState, fetching: boolean, now: number): string {
  if (fetching) {
    return FETCHING_TEXT
  }
  if (state.kind === "ready") {
    return `${dayAwareClockTime(state.takenAt, now)} 時点`
  }
  if (state.kind === "unavailable" && state.takenAt !== undefined) {
    return `${dayAwareClockTime(state.takenAt, now)} に失敗`
  }
  return TIME_PLACEHOLDER
}

function percentageText(window: WindowDisplay): string {
  return window.utilization === undefined
    ? TIME_PLACEHOLDER
    : `${String(Math.round(window.utilization))}%`
}

function resetText(window: WindowDisplay, state: PlanUsageState, now: number): string {
  if (window.resetsAt === undefined || state.kind !== "ready") {
    return TIME_PLACEHOLDER
  }
  const at = dayAwareClockTime(window.resetsAt, now)
  return window.resetsAt > now ? `${at}に戻る` : `${at}に戻った`
}
