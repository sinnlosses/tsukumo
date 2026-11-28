// 見本の撮影に使う架空の成果と日記。実物の日記（~/.tsukumo の下）と実物のタスクは写さない。
// タスクの ID は「例-」で始まる架空の名にする（実物の課題の番号の形にしない）。

export const TODAY = "2026-11-28"

/** 欄のある日（候補が「この日の名前」と「できるようになったこと」を出す日）。 */
export const FIELDED_DATE = "2026-11-28"
/** 欄の無い日記の日（欄を足す前に書いた日記）。 */
export const PLAIN_DATE = "2026-11-25"
/** 日記の無い日（タスクは終えたが、まだ振り返っていない）。 */
export const BLANK_DATE = "2026-11-27"

const TASKS = {
  [FIELDED_DATE]: [
    { id: "例-41", summary: "目次の行に日付だけでなく、その日の見出しを出す" },
    { id: "例-42", summary: "成果の画面の吹き出しが、長い本文で崩れないようにする" },
    { id: "例-43", summary: "見開きの左ページの余白を、狭い幅でも保つ" },
    { id: "例-44", summary: "架空のタスクの題（四件目。一覧の上限を見るための行）" },
    { id: "例-45", summary: "架空のタスクの題（五件目。「ほか n 件」に畳まれる行）" },
  ],
  [PLAIN_DATE]: [
    { id: "例-31", summary: "灯りの暦の凡例を、色だけに頼らない形にする" },
    { id: "例-32", summary: "振り返りのボタンを、書いているあいだ押せなくする" },
  ],
  [BLANK_DATE]: [
    { id: "例-36", summary: "しおりの理由を、見開きの中で折り返す" },
    { id: "例-37", summary: "日記帳を閉じたとき、開いた場所へ戻る" },
  ],
}

/** 1段落あたり 400字まで、段落の区切りは空行（GH-2714 以後の依頼文の形）。 */
const FIELDED_BODY_MORNING =
  "朝いちばんに、目次の行を直しました。日付だけが並んでいた行に、その日の見出しが付いて、めくらなくてもどの日に何があったか分かるようになりました。\n\n" +
  "昼すぎには、吹き出しが長い本文で窮屈になるのを直しました。読み返すと、言葉が詰まって息苦しかったのが、ゆったり並ぶようになっていて、少しほっとしました。"
const FIELDED_BODY_EVENING =
  "夕方は、狭い幅で見開きを開いたときの左ページの余白を整えました。手のひらの画面でも、しおりと本文が押し合わずに並びます。\n\n" +
  "三つとも小さな直しですが、読み返す人の目線で一日を過ごせた気がします。明日は、まだ白紙の日にも、そっと声をかけられる形を考えたいです。"

const PLAIN_BODY =
  "灯りの暦の凡例を、色だけに頼らない形にしました。濃さの違いに小さな印が付いて、色の見分けがつきにくい日でも読めます。\n\n" +
  "振り返りのボタンは、書いているあいだ押せないようにしました。二度押して二重に書いてしまう心配が無くなりました。"

/** 欄のある日の「この日の名前」と「できるようになったこと」（ADR 0094 論点 7 の形）。 */
export const DAY_FIELDS = {
  dayName: "目次がしゃべりだした日",
  abilities: [
    { taskId: "例-41", text: "目次を開くだけで、どの日に何があったか分かるようになった", summary: TASKS[FIELDED_DATE][0].summary },
    { taskId: "例-42", text: "長い日記でも、吹き出しの中でゆったり読めるようになった", summary: TASKS[FIELDED_DATE][1].summary },
    { taskId: "例-43", text: "狭い画面でも、しおりと本文が押し合わずに並ぶようになった", summary: TASKS[FIELDED_DATE][2].summary },
  ],
}

/** 目次に並ぶ日（新しい順）と、欄のある日の名前。欄の無い日は名前が無い。 */
export const TOC_DAYS = [
  { date: FIELDED_DATE, dayName: DAY_FIELDS.dayName },
  { date: "2026-11-26", dayName: "しおりが迷子にならない日" },
  { date: PLAIN_DATE },
  { date: "2026-11-20", dayName: "白紙にも灯りがともる日" },
  { date: "2026-11-14" },
  { date: "2026-10-31", dayName: "ボタンが二度押しを忘れた日" },
  { date: "2026-10-22" },
]

const at = (date, time) => `${date}T${time}:00+09:00`

function diaryOf(date) {
  if (date === FIELDED_DATE) {
    return {
      kind: "written",
      diary: {
        version: 1,
        date,
        paragraphs: [
          { writtenAt: at(date, "13:05"), body: FIELDED_BODY_MORNING, expression: "proud", writer: { pack: "tsukumo", name: "tsukumo" } },
          { writtenAt: at(date, "18:40"), body: FIELDED_BODY_EVENING, expression: "proud", writer: { pack: "tsukumo", name: "tsukumo" } },
        ],
        bookmark: { kind: "placed", taskId: "例-41", summary: TASKS[date][0].summary, reason: "めくらずに、日の顔が見えるようになったから" },
      },
    }
  }
  if (date === PLAIN_DATE) {
    return {
      kind: "written",
      diary: {
        version: 1,
        date,
        paragraphs: [{ writtenAt: at(date, "17:20"), body: PLAIN_BODY, expression: "proud", writer: { pack: "tsukumo", name: "tsukumo" } }],
        bookmark: { kind: "placed", taskId: "例-31", summary: TASKS[date][0].summary, reason: "色の見分けに頼らなくなったから" },
      },
    }
  }
  return { kind: "none" }
}

/** `achievement.day` の応答。 */
export function dayResponse(date) {
  return {
    kind: "known",
    date,
    today: TODAY,
    doneTasks: TASKS[date] ?? [{ id: "例-90", summary: "架空のタスクの題" }],
    graduations: [],
    milestones: [],
    diary: diaryOf(date),
  }
}

/** `achievement.calendar` の応答（今日を含む直近5週）。 */
export function calendarResponse() {
  const today = Temporal.PlainDate.from(TODAY)
  const start = today.subtract({ days: today.dayOfWeek - 1 }).subtract({ weeks: 4 })
  const days = []
  for (let cursor = start; Temporal.PlainDate.compare(cursor, today) <= 0; cursor = cursor.add({ days: 1 })) {
    const date = cursor.toString()
    days.push({ date, count: TASKS[date]?.length ?? (cursor.day % 3 === 0 ? 2 : cursor.day % 4 === 0 ? 1 : 0) })
  }
  return { kind: "known", today: TODAY, days, diaryDates: TOC_DAYS.map((day) => day.date) }
}
