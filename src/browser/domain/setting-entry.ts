// 設定の行の名前と、名前の下に出す説明の正典。ワークフローの面は自分で値を持つので載せない。
// 数値の範囲や既定の値は実物から読めるので説明の文に入れない。

import { fromEntries, map } from "remeda"

/** ページの名前（「既定に戻す」を持つページ）。 */
export const SETTING_FACE_LABEL = {
  look: "見た目",
  "session-default": "新しいセッション",
  reveal: "演出",
  "launch-skill": "タスクの実行",
} as const

export type SettingFaceKey = keyof typeof SETTING_FACE_LABEL

type SettingGroupHeading = {
  readonly label: string
  readonly note?: string
}

/** 面の中の群（ページの中で行を束ねる見出し）の名前と、名前の横に添える注。探す欄が当てるのは名前だけ。 */
export const SETTING_GROUP_HEADING = {
  "custom-color": { label: "カスタムの色", note: "地・領域・字の3色を 16 進で決める" },
  backdrop: { label: "背景とパネル", note: "背景の絵とパネルの重なり方" },
  hub: { label: "セッションのサイドバー", note: "左に並べるセッションの行。ハブの画面と共通" },
  "background-model": {
    label: "裏方のモデル",
    note: "画面の小さな文を作るモデル。既定のままでよい",
  },
  "speaking-pace": {
    label: "話しかける間合い",
    note: "キャラクターが自分から話しかけるまでの間",
  },
} as const satisfies Record<string, SettingGroupHeading>

export type SettingGroupKey = keyof typeof SETTING_GROUP_HEADING

export type SettingEntry = {
  readonly faceKey: SettingFaceKey
  readonly itemKey: string
  readonly label: string
  readonly description: string
  /** 面の中の群の見出しの下に並ぶ行だけが持つ。 */
  readonly group?: SettingGroupKey
}

export const SETTING_ENTRIES = [
  {
    faceKey: "look",
    itemKey: "color-ground",
    label: "地の色",
    description: "画面のいちばん奥の色",
    group: "custom-color",
  },
  {
    faceKey: "look",
    itemKey: "color-surface",
    label: "領域の色",
    description: "紙・入力欄・パネルの地の色",
    group: "custom-color",
  },
  {
    faceKey: "look",
    itemKey: "color-ink",
    label: "字の色",
    description: "本文の字の色。地との差が足りない色は受け取らず、理由を出す",
    group: "custom-color",
  },
  {
    faceKey: "look",
    itemKey: "veil",
    label: "背景の暗さ",
    description: "背景の絵に掛ける暗幕。既定の濃さはキャラクターごとに決まっている",
    group: "backdrop",
  },
  {
    faceKey: "look",
    itemKey: "blur",
    label: "パネルのぼかし",
    description: "パネルの後ろの背景をぼかす量",
    group: "backdrop",
  },
  {
    faceKey: "look",
    itemKey: "fill",
    label: "パネルの濃さ",
    description: "パネルの地の不透明さ",
    group: "backdrop",
  },
  {
    faceKey: "look",
    itemKey: "hubListWidth",
    label: "サイドバーの幅",
    description: "つまみで動かしていないときの幅",
    group: "hub",
  },
  {
    faceKey: "session-default",
    itemKey: "model",
    label: "モデル",
    description: "新しいセッションで最初に使うモデル。入力欄でセッションごとに変えられる",
  },
  {
    faceKey: "session-default",
    itemKey: "effort",
    label: "effort（考える深さ）",
    description: "深いほど答えが遅く、使用量も増える",
  },
  {
    faceKey: "session-default",
    itemKey: "permissionMode",
    label: "許可モード",
    description: "ファイルの書き換えやコマンドを、聞いてから行うか自動で判定するか",
  },
  {
    faceKey: "session-default",
    itemKey: "figurePreference",
    label: "図の既定",
    description: "レポートに図を置くか、文を主にするか",
  },
  {
    faceKey: "session-default",
    itemKey: "reportBodyForm",
    label: "本文の組み方",
    description: "レポートの本文をセクションで組むか、スライドを縦に並べるか",
  },
  {
    faceKey: "session-default",
    itemKey: "background-recommendation",
    label: "おすすめ",
    description: "サイドバーの「次のタスク」の理由の文を作る",
    group: "background-model",
  },
  {
    faceKey: "session-default",
    itemKey: "background-welcomeGreeting",
    label: "迎えの一言",
    description: "起動したときにキャラクターが言う一言を作る",
    group: "background-model",
  },
  {
    faceKey: "session-default",
    itemKey: "background-chatConsolidation",
    label: "雑談の記憶の整理",
    description: "雑談のあらすじと「覚えたこと」をまとめる",
    group: "background-model",
  },
  {
    faceKey: "session-default",
    itemKey: "background-characterGeneration",
    label: "キャラクターの生成",
    description: "キャラクター画面で新しいキャラクターを作る",
    group: "background-model",
  },
  {
    faceKey: "reveal",
    itemKey: "revealSpeed",
    label: "書き上げる速さ",
    description: "レポートとセリフを書き上げる演出の速さ",
  },
  {
    faceKey: "reveal",
    itemKey: "motion",
    label: "動き",
    description: "立ち絵や点々の常時の動きを減らすか",
  },
  {
    faceKey: "reveal",
    itemKey: "waitingLine",
    label: "待ちの一言",
    description: "作業が終わってきみが黙っているとき、次の一手を言うまでの間",
    group: "speaking-pace",
  },
  {
    faceKey: "reveal",
    itemKey: "progressNudge",
    label: "進み具合の催促",
    description: "作業が長引いてセリフが途切れたとき、様子を話すよう促すまでの間",
    group: "speaking-pace",
  },
  {
    faceKey: "launch-skill",
    itemKey: "launchSkill",
    label: "起動するスキル",
    description: "タスクの実行で呼ぶスキル。未設定なら「タスク GH-xxxx を進めて」と送る",
  },
] as const satisfies readonly SettingEntry[]

/** 項目の名前（行ごとに1つ）。 */
export type SettingEntryKey = (typeof SETTING_ENTRIES)[number]["itemKey"]

const SETTING_ENTRY_BY_KEY = fromEntries(
  map(SETTING_ENTRIES, (entry) => [entry.itemKey, entry] as const),
)

export function settingEntryOf(itemKey: SettingEntryKey): SettingEntry {
  return SETTING_ENTRY_BY_KEY[itemKey]
}

export function settingEntryLabel(itemKey: SettingEntryKey): string {
  return SETTING_ENTRY_BY_KEY[itemKey].label
}
