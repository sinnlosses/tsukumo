// 日付ごとに記録を登録するテストが、ローカルの日時からエポックミリ秒を組む。

/** ローカルの日時を、いまのタイムゾーンでのエポックミリ秒にする。 */
export function localEpochMs(dateTime: string): number {
  return Temporal.PlainDateTime.from(dateTime).toZonedDateTime(Temporal.Now.timeZoneId())
    .epochMilliseconds
}
