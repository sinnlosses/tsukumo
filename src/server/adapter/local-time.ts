// `~/.tsukumo/` に登録する JSONL の「いつ」の書き方。日の境目も時差もそのマシンのローカル時刻で決める。
//
// 引数のエポックミリ秒だけを読むように見えて、OS のタイムゾーン（`Temporal.Now.timeZoneId()`）に依っている。
// 保存先を日付で分けるファイルが複数あり、同じ日の境目で切れていないと後から突き合わせられないので、書き方はここに1つだけ置く。
// 素通しに見えても呼び出し側へ畳まない。`Temporal.Now` が散ると、日の境目の決め方が複数箇所に分かれる。
// `Temporal.Now` を読むのは `createServerClock` と `timeZoneId` の中だけで、今日は引数の時計から導く。

/**
 * サーバの時計（いまのエポックミリ秒を返す関数）。サーバで「いま」を読むのはここだけ（検査が縛る）。
 * `fixed`（`TSUKUMO_FIXED_CLOCK`）があれば、その瞬間で止まった進まない時計を返す。
 */
export function createServerClock(fixed?: Temporal.Instant): () => number {
  if (fixed !== undefined) {
    const frozen = fixed.epochMilliseconds
    return () => frozen
  }
  return () => Temporal.Now.instant().epochMilliseconds
}

/** ローカル時刻での `YYYY-MM-DD`（日付ごとのファイルの名前）。 */
export function localDateKey(epochMilliseconds: number): string {
  return localTimeAt(epochMilliseconds).toPlainDate().toString()
}

/** `now` が指す今日のローカル日付（`YYYY-MM-DD`）。 */
export function todayLocalDateKey(now: () => number): string {
  return localDateKey(now())
}

/** `now` から次のローカルの日の始まりまでのミリ秒。 */
export function millisecondsUntilNextLocalDay(now: () => number): number {
  const at = localTimeAt(now())
  return (
    at.toPlainDate().add({ days: 1 }).toZonedDateTime(at.timeZoneId).epochMilliseconds -
    at.epochMilliseconds
  )
}

/**
 * 日付キー（`YYYY-MM-DD`）が指すローカルの日の、始まりと終わり（エポックミリ秒。終わりは次の日の始まりで、含まない）。
 * 時計は読まない。
 * 呼ぶ側は検証済みの日付キーを渡す（壊れた値だと投げる）。
 */
export function localDateEpochRange(dateKey: string): {
  readonly startEpochMilliseconds: number
  readonly endEpochMilliseconds: number
} {
  const zone = timeZoneId()
  const date = Temporal.PlainDate.from(dateKey)
  return {
    startEpochMilliseconds: date.toZonedDateTime(zone).epochMilliseconds,
    endEpochMilliseconds: date.add({ days: 1 }).toZonedDateTime(zone).epochMilliseconds,
  }
}

/** ローカル時刻の月・曜日（1 が月曜、7 が日曜）・時。 */
export function localCalendarAt(epochMilliseconds: number): {
  readonly month: number
  readonly dayOfWeek: number
  readonly hour: number
} {
  const local = localTimeAt(epochMilliseconds)
  return { month: local.month, dayOfWeek: local.dayOfWeek, hour: local.hour }
}

/** ローカル時刻の年月日と時分秒。 */
export function localPlainDateTimeAt(epochMilliseconds: number): Temporal.PlainDateTime {
  return localTimeAt(epochMilliseconds).toPlainDateTime()
}

/** ISO 8601（オフセット付き）。行だけで時刻が決まる。 */
export function isoWithOffset(epochMilliseconds: number): string {
  // 秒より下は書かない（既に登録した行と同じ書式を保つ）。
  // `fractionalSecondDigits` の既定は、ミリ秒が残るとそれを書いてしまう。
  return localTimeAt(epochMilliseconds).toString({
    timeZoneName: "never",
    fractionalSecondDigits: 0,
  })
}

/**
 * ローカル時刻の `YYYY-MM-DD` か `YYYY-MM-DDTHH:MM[:SS]` が指す瞬間（エポックミリ秒）。
 * 日付だけならその日の始まり。読めなければ `undefined`。
 */
export function localDateTimeEpochMilliseconds(raw: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(raw)) {
    return undefined
  }
  try {
    return Temporal.PlainDateTime.from(raw).toZonedDateTime(timeZoneId()).epochMilliseconds
  } catch {
    // 日時として読めない入力は「指定なし」と同じに扱う
    return undefined
  }
}

function localTimeAt(epochMilliseconds: number): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(epochMilliseconds).toZonedDateTimeISO(timeZoneId())
}

function timeZoneId(): string {
  return Temporal.Now.timeZoneId()
}
