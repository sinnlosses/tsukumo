// 設定のダイアログの中身。頭（歯車の線画・「設定」・×）、左のナビ、右の面を組む。
// 選んでいる面は開閉の店（`useSettingsRequest`）が持つので、閉じて開き直しても最後に見た面で開く。

import clsx from "clsx"
import { Settings, X } from "lucide-react"
import { useState, type ReactElement } from "react"

import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { SETTINGS_GEAR_DOM_ID } from "../domain/settings-gear-dom-id.ts"
import { navMarkOf } from "../domain/settings-nav-mark.ts"
import { useCloseOnScreenChange } from "../hooks/use-close-on-screen-change.ts"
import { useDraftGuard, type DraftGuard } from "../hooks/use-draft-guard.ts"
import type { ScreenNavSettingsGearView } from "../hooks/use-screen-nav.ts"
import { useSettingsNavLayout } from "../hooks/use-settings-nav-layout.ts"
import { useSettings } from "../hooks/use-settings.ts"
import { useWorkflowRepositoryName } from "../hooks/use-workflow-repository-name.ts"
import shellStyles from "../screen-nav.module.css"
import styles from "./screen-nav-settings-dialog.module.css"
import { FACES, type Face } from "./screen-nav-settings-face.tsx"
import gearStyles from "./screen-nav-settings.module.css"
import { SettingsFaceList } from "./settings-face-list.tsx"
import { SettingsHeadSearch } from "./settings-head-search.tsx"
import chipStyles from "./settings-nav-chip.module.css"
import { SettingsNavChip } from "./settings-nav-chip.tsx"
import { SettingsSearchField } from "./settings-search-field.tsx"
import { SettingsSearchResultList } from "./settings-search-result-list.tsx"
import { SettingsSelectedFace } from "./settings-selected-face.tsx"

/** 読み上げに渡す名前（歯車は絵だけなので、名前は `aria-label` と `title` で渡す）。 */
const SETTINGS_LABEL = "設定"

/** 帯の右端の歯車とダイアログ。狭い画面でも頭の1段目の右端に同じ歯車が出て、同じダイアログを開く。 */
export function ScreenNavSettingsGear(props: {
  readonly gear: ScreenNavSettingsGearView
}): ReactElement {
  const { gear } = props
  const guard = useDraftGuard(gear.onClose, FACES[0].key)
  useCloseOnScreenChange(gear.open, guard.requestCloseOnScreenChange)

  // `shellStyles` の class は見た目を持たず、`screen-nav.module.css` の `@media` の選択子を当てるためだけに重ねる。
  return (
    <div className={clsx(gearStyles["screen-nav-settings"], shellStyles["screen-nav-settings"])}>
      <Button
        variant="ghost"
        size="body"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "dialog" }}
        id={SETTINGS_GEAR_DOM_ID}
        ariaLabel={SETTINGS_LABEL}
        title={SETTINGS_LABEL}
        className={gearStyles["screen-nav-settings-toggle"]}
        onClick={gear.onOpen}
      >
        <Settings size={18} strokeWidth={1.8} />
      </Button>
      <Dialog
        open={gear.open}
        ariaLabel={SETTINGS_LABEL}
        backdrop="dim"
        placement={{ kind: "auto" }}
        onClose={guard.requestClose}
        className={styles["dialog"]}
      >
        {gear.open && <ScreenNavSettingsDialogBody guard={guard} />}
      </Dialog>
    </div>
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
