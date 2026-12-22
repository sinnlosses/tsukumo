// 設定のダイアログの「ワークフロー」の面。頭は範囲の札と保存先の絶対パスの1行で、欄をサーバが配った設定のセクションの順に置く。
// 見出しのある設定のセクションは群の見出しで束ね、見出しの無い設定のセクションは束ねずに行を置く。
// 選択とコマンドの欄はほかの面と同じ「名前＋説明 ｜ 操作」の行で、選択は区切りボタンと選んだ選択肢の説明1行、コマンドは行の右の入力欄。
// 並びの欄は頭の行・1行の札（つかむ点・番号・名前・識別子・説明・「…」）の並び・並びに入っていないスキルの札を置く。
// 読み取り専用の欄は名前・説明・値の字だけで、入力は置かない。欄が全部読み取り専用の設定のセクションは名前と値の一覧にする。
// 使う条件を満たさない欄は、操作を置かずに値と条件を1行ずつ見せる。
// 下の帯に「キャンセル」「保存」を置き、操作は保存するまで書かない。
// 欄はワークフローの設定コマンドから来たものだけで、出せないときと欄が0個のときは、欄を出さずに何が無いかを1文で言う（欄が0個なら保存の帯も出さない）。

import { useRef, type ReactElement } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { useUnmountEffect } from "../../../../hooks/use-mount-effect.ts"
import {
  useWorkflowSetting,
  type ScreenNavWorkflowSettingSection,
} from "../hooks/use-workflow-setting.ts"
import { useWorkflowDraft, type WorkflowPendingSave } from "../hooks/workflow-draft-store.ts"
import { ScreenNavSettingsFaceFrame } from "./screen-nav-settings-face-frame.tsx"
import { ScreenNavSettingsGroup } from "./screen-nav-settings-group.tsx"
import type { ScreenNavSettingsStoreProps } from "./screen-nav-settings-store.tsx"
import { WorkflowField } from "./workflow-field/workflow-field.tsx"
import { WorkflowValueList } from "./workflow-field/workflow-value-list.tsx"
import { WorkflowMessage } from "./workflow-message/workflow-message.tsx"
import { WorkflowSaveBand } from "./workflow-save-band/workflow-save-band.tsx"

export function ScreenNavSettingsWorkflowFace(props: {
  readonly title: string
  readonly store: ScreenNavSettingsStoreProps
}): ReactElement {
  const setting = useWorkflowSetting()
  // 保存の口は描くたびに作り直されるので、預けるのは最新の口を呼ぶ1つの関数だけにして、件数が変わったときに預け直す。
  const latestSave = useRef<() => Promise<boolean>>(() => Promise.resolve(true))
  const latestPending = useRef<() => WorkflowPendingSave>(() => ({ kind: "idle" }))
  const draftCount = setting.kind === "available" ? setting.draftCount : 0
  const canSave = setting.kind === "available" ? setting.canSave : true
  const busy = setting.kind === "available" && setting.busy
  useExternalSync(() => {
    if (setting.kind === "available") {
      latestSave.current = setting.saveAndWait
      latestPending.current = setting.pendingSave
    }
  }, [setting])
  useExternalSync(() => {
    const { register, clear } = useWorkflowDraft.getState()
    if (draftCount > 0 || busy) {
      register({
        count: draftCount,
        canSave,
        save: () => latestSave.current(),
        pendingSave: () => latestPending.current(),
      })
    } else {
      clear()
    }
  }, [draftCount, canSave, busy])
  useUnmountEffect(() => {
    useWorkflowDraft.getState().clear()
  })

  switch (setting.kind) {
    case "loading":
      return (
        <ScreenNavSettingsFaceFrame title={props.title} store={props.store} foot={undefined}>
          <WorkflowMessage text="ワークフローの設定を読んでいる…" tone="ink-quiet" />
        </ScreenNavSettingsFaceFrame>
      )
    case "unreachable":
      return (
        <ScreenNavSettingsFaceFrame title={props.title} store={props.store} foot={undefined}>
          <WorkflowMessage text={setting.message} tone="state-warn" />
        </ScreenNavSettingsFaceFrame>
      )
    case "unavailable":
      return (
        <ScreenNavSettingsFaceFrame
          title={props.title}
          store={{ ...props.store, store: setting.configPath }}
          foot={undefined}
        >
          <WorkflowMessage text={setting.message} tone="ink" />
        </ScreenNavSettingsFaceFrame>
      )
    case "available":
      return (
        <ScreenNavSettingsFaceFrame
          title={props.title}
          store={{ ...props.store, store: setting.configPath }}
          foot={
            setting.sections.length === 0 ? undefined : (
              <WorkflowSaveBand
                change={setting.change}
                draftCount={setting.draftCount}
                busy={setting.busy}
                onSave={setting.onSave}
                onCancel={setting.onCancel}
                canSave={setting.canSave}
              />
            )
          }
        >
          {setting.sections.length === 0 && (
            <WorkflowMessage
              text="画面から変えられる設定をワークフローが配っていない。"
              tone="ink"
            />
          )}
          {setting.sections.map((section) => (
            <WorkflowSection
              key={section.rows.map((row) => row.key).join(" ")}
              section={section}
              busy={setting.busy}
            />
          ))}
        </ScreenNavSettingsFaceFrame>
      )
  }
}

function WorkflowSection(props: {
  readonly section: ScreenNavWorkflowSettingSection
  readonly busy: boolean
}): ReactElement {
  const { section } = props
  const { heading } = section
  const fields =
    section.layout === "values" ? (
      <WorkflowValueList rows={section.rows} />
    ) : (
      section.rows.map((row) => <WorkflowField key={row.key} row={row} busy={props.busy} />)
    )
  return heading.kind === "shown" ? (
    <ScreenNavSettingsGroup label={heading.label} note={heading.note}>
      {fields}
    </ScreenNavSettingsGroup>
  ) : (
    <>{fields}</>
  )
}
