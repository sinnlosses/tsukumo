// 書き出すファイルの名前。レポートは `tsukumo-report-<タスクID か題>-<YYYYMMDD>-<HHmm>.html`、図は `tsukumo-figure-<YYYYMMDD>-<HHmm>.png`。
// 同じ名前があれば `-2` から足す。

const MAX_TITLE_LENGTH = 24
const FALLBACK_TITLE = "session"

export type ReportExportFileNameInput = {
  readonly taskId?: string
  readonly sessionTitle: string
  /** 利用者のローカル時刻。 */
  readonly now: Temporal.PlainDateTime
  readonly existingNames: ReadonlySet<string>
}

export function reportExportFileName(input: ReportExportFileNameInput): string {
  const label = fileSafe(input.taskId ?? "") || fileSafe(input.sessionTitle) || FALLBACK_TITLE
  return unusedName(`tsukumo-report-${label}-${stamp(input.now)}`, ".html", input.existingNames)
}

export function figureExportFileName(input: {
  /** 利用者のローカル時刻。 */
  readonly now: Temporal.PlainDateTime
  readonly existingNames: ReadonlySet<string>
}): string {
  return unusedName(`tsukumo-figure-${stamp(input.now)}`, ".png", input.existingNames)
}

function unusedName(base: string, extension: string, existingNames: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const name = `${base}${n === 1 ? "" : `-${n}`}${extension}`
    if (!existingNames.has(name)) {
      return name
    }
  }
}

function fileSafe(text: string): string {
  return [
    ...text
      // eslint-disable-next-line no-control-regex
      .replaceAll(/[\u0000-\u001f\u007f/\\:*?"<>|.]/g, "")
      .trim()
      .replaceAll(/\s+/g, "-"),
  ]
    .slice(0, MAX_TITLE_LENGTH)
    .join("")
    .replace(/^-+|-+$/g, "")
}

function stamp(time: Temporal.PlainDateTime): string {
  return `${time.year}${two(time.month)}${two(time.day)}-${two(time.hour)}${two(time.minute)}`
}

function two(n: number): string {
  return String(n).padStart(2, "0")
}
