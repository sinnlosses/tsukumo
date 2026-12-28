// 設定のダイアログの中身。頭（歯車の線画・「設定」・×）、左のナビ、右の面を組む。
// 選んでいる面は開閉の店（`useSettingsRequest`）が持つので、閉じて開き直しても最後に見た面で開く。

import { Settings, X } from "lucide-react"
import { useState, type ReactElement } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { returnFocus } from "../../../../utils/focus-return.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { SETTINGS_GEAR_DOM_ID } from "../domain/settings-gear-dom-id.ts"
import { navMarkOf } from "../domain/settings-nav-mark.ts"
import { useCloseOnScreenChange } from "../hooks/use-close-on-screen-change.ts"
import { useDraftGuard, type DraftGuard } from "../hooks/use-draft-guard.ts"
import { useSettingsNavLayout } from "../hooks/use-settings-nav-layout.ts"
import { useSettings } from "../hooks/use-settings.ts"
import { useWorkflowRepositoryName } from "../hooks/use-workflow-repository-name.ts"
import styles from "./screen-nav-settings-dialog.module.css"
import { FACES, type Face } from "./screen-nav-settings-face.tsx"
import { SettingsFaceList } from "./settings-face-list.tsx"
import { SettingsHeadSearch } from "./settings-head-search.tsx"
import chipStyles from "./settings-nav-chip.module.css"
import { SettingsNavChip } from "./settings-nav-chip.tsx"
import { SettingsSearchField } from "./settings-search-field.tsx"
import { SettingsSearchResultList } from "./settings-search-result-list.tsx"
import { SettingsSelectedFace } from "./settings-selected-face.tsx"

const SETTINGS_LABEL = "設定"

/**
 * 設定のダイアログ。入口のボタン（`ScreenNavSettingsGear`）は置き場が変わるので、画面に1つだけここをマウントする。
 * Esc・×・背景のどれで閉じたときも、開いた口（取れなければいま出ている入口）へフォーカスを戻す。
 */
export function ScreenNavSettingsDialog(): ReactElement {
  const open = useSettingsRequest((state) => state.open)
  const opener = useSettingsRequest((state) => state.opener)
  const closeSettings = useSettingsRequest((state) => state.closeSettings)
  useExternalSync(() => {
    if (!open) {
      return
    }
    return () => {
      returnFocus(SETTINGS_GEAR_DOM_ID, opener)
    }
  }, [open, opener])
  const guard = useDraftGuard(closeSettings, FACES[0].key)
  useCloseOnScreenChange(open, guard.requestCloseOnScreenChange)

  return (
    <Dialog
      open={open}
      ariaLabel={SETTINGS_LABEL}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={guard.requestClose}
      className={styles["dialog"]}
    >
      {open && <ScreenNavSettingsDialogBody guard={guard} />}
    </Dialog>
  )
}

function ScreenNavSettingsDialogBody(props: { readonly guard: DraftGuard }): ReactElement {
  const { guard } = props
  const settings = useSettings()
  const selectedKey = useSettingsRequest((state) => state.faceKey)
  const selected: Face = FACES.find((face) => face.key === selectedKey) ?? FACES[0]
  const openSettings = useSettingsRequest((state) => state.openSettings)
  const repositoryName = useWorkflowRepositoryName()
  const marks = new Map(
    FACES.map((face) => [face.key, navMarkOf(face, guard.draftCount, settings.pageReset)]),
  )
  const [query, setQuery] = useState("")
  const word = query.trim()
  const layout = useSettingsNavLayout()

  return (
    <>
      <header className={styles["head"]}>
        <Settings size={18} strokeWidth={1.8} className={styles["head-icon"]} />
        <Text
          element="h1"
          size="subheading"
          tone="ink"
          weight="bold"
          className={styles["head-title"]}
        >
          設定
        </Text>
        {layout === "chip-low" && <SettingsHeadSearch value={query} onChange={setQuery} />}
        <Button
          variant="ghost"
          size="subheading"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          ariaLabel="閉じる（Esc）"
          className={styles["close"]}
          onClick={guard.requestClose}
        >
          <X size={18} strokeWidth={1.8} />
        </Button>
      </header>
      <div className={styles["main"]}>
        {layout === "side" ? (
          <nav className={styles["nav"]} aria-label="設定の項目">
            <div>
              <SettingsSearchField value={query} onChange={setQuery} />
            </div>
            <SettingsFaceList
              selectedKey={selected.key}
              marks={marks}
              repositoryName={repositoryName}
              onPickFace={guard.requestFace}
              onReplayFirstNotes={settings.onReplayFirstNotes}
            />
          </nav>
        ) : (
          <div className={chipStyles["band"]}>
            {layout === "chip" && (
              <div className={chipStyles["band-search"]}>
                <SettingsSearchField value={query} onChange={setQuery} />
              </div>
            )}
            <SettingsNavChip
              selected={selected}
              marks={marks}
              repositoryName={repositoryName}
              showGroup={layout === "chip"}
              onPickFace={guard.requestFace}
              onReplayFirstNotes={settings.onReplayFirstNotes}
            />
          </div>
        )}
        {word === "" ? (
          <section key={selected.key} className={styles["face"]} aria-label={selected.label}>
            <SettingsSelectedFace face={selected} settings={settings} />
          </section>
        ) : (
          <section key="search" className={styles["face"]} aria-label="探した結果">
            <SettingsSearchResultList
              word={word}
              onPick={(target) => {
                openSettings(target)
                setQuery("")
              }}
            />
          </section>
        )}
      </div>
      {guard.pending.kind !== "none" && (
        <div className={styles["confirm"]}>
          <div
            className={styles["confirm-box"]}
            role="alertdialog"
            aria-label="未保存の変更"
            aria-modal="true"
          >
            <Text
              element="p"
              size="body"
              tone="ink"
              weight="bold"
              className={styles["confirm-title"]}
            >
              ワークフローの変更が保存されていない
            </Text>
            <Text
              element="p"
              size="label"
              tone="ink-quiet"
              weight="inherit"
              className={styles["confirm-title"]}
            >
              {`.tw/config.toml へまだ書いていない変更が ${String(guard.draftCount)} 件ある。`}
            </Text>
            <div className={styles["confirm-actions"]}>
              <Button
                variant="secondary"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                className={styles["confirm-button"]}
                onClick={guard.onDiscard}
              >
                {guard.pending.kind === "close" ? "捨てて閉じる" : "捨てて移る"}
              </Button>
              <Button
                variant="primary"
                size="label"
                pressed="none"
                disabled={!guard.canSave}
                disclosure={{ kind: "none" }}
                className={styles["confirm-button"]}
                onClick={guard.onSave}
              >
                {guard.pending.kind === "close" ? "保存して閉じる" : "保存して移る"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
