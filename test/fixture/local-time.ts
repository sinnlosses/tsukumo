// 日付ごとに記録を登録するテストが、ローカルの日時からエポックミリ秒を組む。

/** ローカルの日時を、いまのタイムゾーンでのエポックミリ秒にする。 */
export function localEpochMs(dateTime: string): number {
  return Temporal.PlainDateTime.from(dateTime).toZonedDateTime(Temporal.Now.timeZoneId())
    .epochMilliseconds
}

/** ある日のローカル正午のエポックミリ秒（日をまたぐ心配をしない値）。 */
export function noonOn(year: number, month: number, day: number): number {
  return Temporal.ZonedDateTime.from({
    year,
    month,
    day,
    hour: 12,
    minute: 0,
    second: 0,
    timeZone: Temporal.Now.timeZoneId(),
  }).epochMilliseconds
}
