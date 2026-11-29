// 見本の撮影に使う架空の成果と日記。実物の日記（~/.tsukumo の下）と実物のタスクは写さない。
// タスクの ID は「例-」で始まる架空の名にする（実物の課題の番号の形にしない）。
// 利用者のひとことも架空の文（会話の内容と同じ扱いの文なので、実物を写さない）。

export const TODAY = "2026-11-29"

/** 日記の無い今日（タスクは終えたが、まだ振り返っていない）。 */
export const BLANK_TODAY = "2026-11-29"
/** ひとことに触れた次の日記の日（欄のある日）。 */
export const TOUCHED_DATE = "2026-11-28"
/** 利用者がひとことを返した日（欄の無い日記）。 */
export const REPLIED_DATE = "2026-11-27"
/** 日記の無い過去の日。 */
export const BLANK_PAST = "2026-11-26"
/** 日記はあるが、ひとことを返していない日。 */
export const UNREPLIED_DATE = "2026-11-25"

/** 利用者のひとこと（架空）。 */
export const REPLY_TEXT = "凡例の印、さっそく助かった。次は暦のほうも見てみたい。"
export const REPLY_WRITTEN_AT = "2026-11-27T22:10:00+09:00"

const TASKS = {
  [BLANK_TODAY]: [
    { id: "例-51", summary: "灯りの暦のマスを、押しやすい大きさにそろえる" },
    { id: "例-52", summary: "見開きの頭の行の題を、狭い幅で折り返す" },
  ],
  [TOUCHED_DATE]: [
    { id: "例-41", summary: "灯りの暦の月の切り替えを、矢印のキーでも動かせるようにする" },
    { id: "例-42", summary: "成果の画面の吹き出しが、長い本文で崩れないようにする" },
    { id: "例-43", summary: "見開きの左ページの余白を、狭い幅でも保つ" },
  ],
  [REPLIED_DATE]: [
    { id: "例-31", summary: "灯りの暦の凡例を、色だけに頼らない形にする" },
    { id: "例-32", summary: "振り返りのボタンを、書いているあいだ押せなくする" },
  ],
  [BLANK_PAST]: [
    { id: "例-36", summary: "しおりの理由を、見開きの中で折り返す" },
    { id: "例-37", summary: "日記帳を閉じたとき、開いた場所へ戻る" },
  ],
  [UNREPLIED_DATE]: [
    { id: "例-21", summary: "目次の行に日付だけでなく、その日の見出しを出す" },
    { id: "例-22", summary: "日記帳の頁送りを、端で止める" },
  ],
}

const WRITER = { pack: "tsukumo", name: "tsukumo" }
const at = (date, time) => `${date}T${time}:00+09:00`

/** ひとことに触れた日記（次の日記がひとことを材料にした形）。触れる言い回しは書き手のもので、画面の固定の文ではない。 */
const TOUCHED_BODY_1 =
  "昼すぎには、吹き出しが長い本文で窮屈になるのを直しました。言葉がゆったり並ぶようになって、少しほっとしました。"
const TOUCHED_BODY_2 =
  "きのうの日記に「次は暦のほうも見てみたい」と返してもらったので、夕方に灯りの暦を開きました。月を切り替えるのに、矢印のキーでも動けるようにしました。\n\n" +
  "返してもらった一行が、一日の道しるべになりました。"

const REPLIED_BODY =
  "灯りの暦の凡例を、色だけに頼らない形にしました。濃さの違いに小さな印が付いて、色の見分けがつきにくい日でも読めます。\n\n" +
  "振り返りのボタンは、書いているあいだ押せないようにしました。二度押して二重に書いてしまう心配が無くなりました。"

const UNREPLIED_BODY =
  "目次の行に、その日の見出しが並ぶようになりました。めくらなくても、どの日に何があったか分かります。\n\n" +
  "頁送りは、端まで来たら止まるようにしました。最後のページの先で迷子になりません。"

function diaryOf(date) {
  if (date === TOUCHED_DATE) {
    return {
      kind: "written",
      diary: {
        version: 1,
        date,
        dayName: "暦が矢印で歩きだした日",
        abilities: [
          { taskId: "例-41", text: "矢印のキーだけで、暦の月を行き来できるようになった", summary: TASKS[date][0].summary },
          { taskId: "例-42", text: "長い日記でも、吹き出しの中でゆったり読めるようになった", summary: TASKS[date][1].summary },
        ],
        paragraphs: [
          { writtenAt: at(date, "13:05"), body: TOUCHED_BODY_1, expression: "proud", writer: WRITER },
          { writtenAt: at(date, "18:40"), body: TOUCHED_BODY_2, expression: "proud", writer: WRITER },
        ],
        bookmark: { kind: "placed", taskId: "例-41", summary: TASKS[date][0].summary, reason: "返してもらったひとことに、その日のうちに応えられたから" },
      },
    }
  }
  if (date === REPLIED_DATE || date === UNREPLIED_DATE) {
    return {
      kind: "written",
      diary: {
        version: 1,
        date,
        paragraphs: [
          { writtenAt: at(date, "17:20"), body: date === REPLIED_DATE ? REPLIED_BODY : UNREPLIED_BODY, expression: "proud", writer: WRITER },
        ],
        bookmark: { kind: "placed", taskId: TASKS[date][0].id, summary: TASKS[date][0].summary, reason: "色の見分けに頼らなくなったから" },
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

/** 日記のある日（暦の応答の diaryDates）。 */
export const DIARY_DATES = [TOUCHED_DATE, REPLIED_DATE, UNREPLIED_DATE, "2026-11-20", "2026-11-14"]

/** `achievement.calendar` の応答（今日を含む直近5週）。 */
export function calendarResponse() {
  const today = Temporal.PlainDate.from(TODAY)
  const start = today.subtract({ days: today.dayOfWeek - 1 }).subtract({ weeks: 4 })
  const days = []
  for (let cursor = start; Temporal.PlainDate.compare(cursor, today) <= 0; cursor = cursor.add({ days: 1 })) {
    const date = cursor.toString()
    days.push({ date, count: TASKS[date]?.length ?? (cursor.day % 3 === 0 ? 2 : cursor.day % 4 === 0 ? 1 : 0) })
  }
  return { kind: "known", today: TODAY, days, diaryDates: DIARY_DATES }
}
