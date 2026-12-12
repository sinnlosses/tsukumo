// 設定のダイアログの面の表（`FACES`）。
// 面は `FACES` に1行ずつ宣言し、足すときはここへ1行書けばダイアログのナビと面に出る。

import { Palette, Play, SlidersHorizontal, Sparkles, Workflow } from "lucide-react"
import type { ComponentType, ReactElement } from "react"

import { SETTING_FACE_LABEL } from "../../../../domain/setting-entry.ts"
import type { ResetFaceKey } from "../hooks/use-settings.ts"
import { ScreenNavSettingsLookFace } from "./screen-nav-settings-look.tsx"
import type { ScreenNavSettingsStoreProps } from "./screen-nav-settings-store.tsx"
import { ScreenNavSettingsWorkflowFace } from "./screen-nav-settings-workflow.tsx"
import {
  ScreenNavSettingsLaunchSkillFace,
  ScreenNavSettingsRevealFace,
  ScreenNavSettingsSessionDefaultFace,
  type ScreenNavSettingsProps,
} from "./screen-nav-settings.tsx"

/**
 * `reset` の面はダイアログが枠を組み、下の帯にその面の項目だけを戻す「既定に戻す」を置く（`key` は `pageReset` の口の名前）。
 * `own` の面は色と関わらない値を書くので、自分で `ScreenNavSettingsFaceFrame` を組んで自分の下の帯を渡す。
 */
export type Face = {
  readonly key: string
  readonly label: string
  /** ナビで並べる群。値がだれに効くか（`you` は利用者のホーム、`repository` はリポジトリの設定ファイル）。 */
  readonly group: ScreenNavSettingsStoreProps["group"]
  /** 値の保存先（実物の持ち先）。`state-file` はサーバが実際のホームから答える。 */
  readonly store: string
  readonly icon: ComponentType<{ readonly size: number; readonly strokeWidth: number }>
} & (
  | {
      readonly key: ResetFaceKey
      readonly foot: "reset"
      readonly Body: (props: ScreenNavSettingsProps) => ReactElement
    }
  | {
      readonly foot: "own"
      readonly Body: (props: {
        readonly title: string
        readonly store: ScreenNavSettingsStoreProps
      }) => ReactElement
    }
)

/** `Face.store` に置くと、設定の保存先（`state.json`）の実際の場所を出す。 */
export const STATE_FILE = "state-file"

/** ナビの群の並びと見出し。`aside` は見出しの右の語で、`repository` の分はリポジトリの名前が読めたときにダイアログが足す。 */
export const FACE_GROUPS = [
  { group: "you", label: "あなた", aside: "全リポジトリ" },
  { group: "repository", label: "このリポジトリ", aside: "" },
] as const satisfies readonly {
  readonly group: Face["group"]
  readonly label: string
  readonly aside: string
}[]

export const FACES = [
  {
    key: "look",
    label: SETTING_FACE_LABEL.look,
    icon: Palette,
    group: "you",
    store: STATE_FILE,
    Body: ScreenNavSettingsLookFace,
    foot: "reset",
  },
  {
    key: "session-default",
    label: SETTING_FACE_LABEL["session-default"],
    icon: SlidersHorizontal,
    group: "you",
    store: STATE_FILE,
    Body: ScreenNavSettingsSessionDefaultFace,
    foot: "reset",
  },
  {
    key: "reveal",
    label: SETTING_FACE_LABEL.reveal,
    icon: Sparkles,
    group: "you",
    store: STATE_FILE,
    Body: ScreenNavSettingsRevealFace,
    foot: "reset",
  },
  {
    key: "launch-skill",
    label: SETTING_FACE_LABEL["launch-skill"],
    icon: Play,
    group: "you",
    store: STATE_FILE,
    Body: ScreenNavSettingsLaunchSkillFace,
    foot: "reset",
  },
  // ワークフローの値は歯車の設定（`settings`）に無く、面が自分で読み書きする。
  {
    key: "workflow",
    label: "ワークフロー",
    icon: Workflow,
    group: "repository",
    store: ".tw/config.toml",
    Body: ScreenNavSettingsWorkflowFace,
    foot: "own",
  },
] satisfies readonly [Face, ...Face[]]
