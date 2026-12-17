// 設定のダイアログの中身。頭（歯車の線画・「設定」・×）、左のナビ、右の面を組む。
// 選んでいる面は開閉の店（`useSettingsRequest`）が持つので、閉じて開き直しても最後に見た面で開く。

import clsx from "clsx"
import { Settings, X } from "lucide-react"
import { useRef, useState, type ReactElement } from "react"

import {
  SETTING_ENTRIES,
  SETTING_FACE_LABEL,
  SETTING_GROUP_HEADING,
  type SettingEntry,
} from "../../../../domain/setting-entry.ts"
import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { focusPressedOpener } from "../../../../utils/focus-return.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { SETTINGS_GEAR_DOM_ID } from "../domain/settings-gear-dom-id.ts"
import { navMarkOf } from "../domain/settings-nav-mark.ts"
import { useCloseOnScreenChange } from "../hooks/use-close-on-screen-change.ts"
import type { ScreenNavSettingsGearView } from "../hooks/use-screen-nav.ts"
import { useSettingsNavLayout } from "../hooks/use-settings-nav-layout.ts"
import { useSettings } from "../hooks/use-settings.ts"
import { useStateFilePath } from "../hooks/use-state-file-path.ts"
import { useWorkflowRepositoryName } from "../hooks/use-workflow-repository-name.ts"
import { useWorkflowDraft, type WorkflowPendingSave } from "../hooks/workflow-draft-store.ts"
import shellStyles from "../screen-nav.module.css"
import styles from "./screen-nav-settings-dialog.module.css"
import { ScreenNavSettingsFaceFrame } from "./screen-nav-settings-face-frame.tsx"
import { FACES, STATE_FILE, type Face } from "./screen-nav-settings-face.tsx"
import gearStyles from "./screen-nav-settings.module.css"
import type { ScreenNavSettingsProps } from "./screen-nav-settings.tsx"
import { SettingsFaceList } from "./settings-face-list.tsx"
import { SettingsHeadSearch } from "./settings-head-search.tsx"
import chipStyles from "./settings-nav-chip.module.css"
import { SettingsNavChip } from "./settings-nav-chip.tsx"
import { SettingsSearchField } from "./settings-search-field.tsx"

/** 読み上げに渡す名前（歯車は絵だけなので、名前は `aria-label` と `title` で渡す）。 */
const SETTINGS_LABEL = "設定"

/** 帯の右端の歯車とダイアログ。狭い画面でも頭の1段目の右端に同じ歯車が出て、同じダイアログを開く。 */
export function ScreenNavSettingsGear(props: {
  readonly gear: ScreenNavSettingsGearView
}): ReactElement {
  const { gear } = props
  const guard = useDraftGuard(gear.onClose)
  useCloseOnScreenChange(gear.open, guard.requestCloseOnScreenChange)

  // `shellStyles` の class は見た目を持たず、`screen-nav.module.css` の `@media` の選択子を当てるためだけに重ねる。
  return (
    <div className={clsx(gearStyles["screen-nav-settings"], shellStyles["screen-nav-settings"])}>
      <button
        type="button"
        id={SETTINGS_GEAR_DOM_ID}
        className={gearStyles["screen-nav-settings-toggle"]}
        aria-haspopup="dialog"
        aria-label={SETTINGS_LABEL}
        title={SETTINGS_LABEL}
        onClick={(event) => {
          focusPressedOpener(event.currentTarget)
          gear.onOpen()
        }}
      >
        <Settings size={18} strokeWidth={1.8} />
      </button>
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

type DraftTarget = { readonly kind: "close" } | { readonly kind: "face"; readonly key: string }

type DraftPending = DraftTarget | { readonly kind: "none" }

type DraftGuard = {
  readonly draftCount: number
  readonly pending: DraftPending
  /** × ・Esc・背景の押下の口。確認が出ているあいだは確認をやめて面へ戻る。 */
  readonly requestClose: () => void
  /** 画面が替わったときの口。確認が出ていても畳まず、閉じる確認に替える。 */
  readonly requestCloseOnScreenChange: () => void
  readonly requestFace: (key: string) => void
  readonly onDiscard: () => void
  readonly onSave: () => void
  readonly canSave: boolean
}

/** 閉じる・ページを移るの口を1つにまとめ、ワークフローに未保存の下書きがあれば確認を挟む。 */
function useDraftGuard(close: () => void): DraftGuard {
  const entry = useWorkflowDraft((state) => state.entry)
  const selectFace = useSettingsRequest((state) => state.selectFace)
  const selectedKey = useSettingsRequest((state) => state.faceKey)
  const [pending, setPending] = useState<DraftPending>({ kind: "none" })
  const waitingTarget = useRef<DraftPending>({ kind: "none" })
  const draftCount = entry?.count ?? 0

  function proceed(target: DraftTarget): void {
    setPending({ kind: "none" })
    if (target.kind === "close") {
      close()
    } else {
      selectFace(target.key)
    }
  }
  async function proceedAfterSaving(saving: Promise<boolean>): Promise<void> {
    const saved = await saving
    const last = waitingTarget.current
    waitingTarget.current = { kind: "none" }
    if (saved && last.kind !== "none") {
      proceed(last)
    }
  }
  function request(target: DraftTarget): void {
    const running: WorkflowPendingSave =
      entry === undefined ? { kind: "idle" } : entry.pendingSave()
    if (running.kind === "saving") {
      // 書いている最中は確認を出さず、書けたあとに最後の要求へ進む。断られたら面に残る。
      const waiting = waitingTarget.current.kind !== "none"
      waitingTarget.current = target
      if (!waiting) {
        void proceedAfterSaving(running.saved)
      }
      return
    }
    if (draftCount === 0) {
      proceed(target)
    } else {
      setPending(target)
    }
  }
  async function saveThenProceed(save: () => Promise<boolean>, target: DraftTarget): Promise<void> {
    if (await save()) {
      proceed(target)
    } else {
      setPending({ kind: "none" })
    }
  }

  return {
    draftCount,
    pending,
    canSave: entry?.canSave ?? true,
    requestClose: () => {
      if (pending.kind === "none") {
        request({ kind: "close" })
      } else {
        setPending({ kind: "none" })
      }
    },
    requestCloseOnScreenChange: () => {
      request({ kind: "close" })
    },
    requestFace: (key) => {
      if (key !== (selectedKey ?? FACES[0].key)) {
        request({ kind: "face", key })
      }
    },
    onDiscard: () => {
      if (pending.kind !== "none") {
        proceed(pending)
      }
    },
    onSave: () => {
      if (pending.kind !== "none" && entry !== undefined) {
        void saveThenProceed(entry.save, pending)
      }
    },
  }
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
        <button
          type="button"
          className={styles["close"]}
          aria-label="閉じる（Esc）"
          onClick={guard.requestClose}
        >
          <X size={18} strokeWidth={1.8} />
        </button>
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
            <SelectedFace face={selected} settings={settings} />
          </section>
        ) : (
          <section key="search" className={styles["face"]} aria-label="探した結果">
            <SearchResults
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

/** 当たった字を差し色にして返す。大文字小文字は区別しない。 */
function Highlighted(props: { readonly text: string; readonly word: string }): ReactElement {
  const { text, word } = props
  const at = text.toLowerCase().indexOf(word.toLowerCase())
  if (at < 0) {
    return <>{text}</>
  }
  const end = at + word.length
  return (
    <>
      {text.slice(0, at)}
      <mark className={styles["hit"]}>{text.slice(at, end)}</mark>
      {text.slice(end)}
    </>
  )
}

/** 名前・説明・群の名前のどれかに語を含む項目を、宣言の並びのまま出す。当てる元は `SETTING_ENTRIES` だけ。 */
function SearchResults(props: {
  readonly word: string
  readonly onPick: (target: { readonly faceKey: string; readonly itemKey: string }) => void
}): ReactElement {
  const { word, onPick } = props
  const needle = word.toLowerCase()
  const includesWord = (text: string): boolean => text.toLowerCase().includes(needle)
  const entries: readonly SettingEntry[] = SETTING_ENTRIES
  const hits = entries.filter(
    (entry) =>
      includesWord(entry.label) ||
      includesWord(entry.description) ||
      (entry.group !== undefined && includesWord(SETTING_GROUP_HEADING[entry.group].label)),
  )
  return (
    <div className={styles["results"]}>
      <Text
        element="h2"
        size="subheading"
        tone="ink"
        weight="bold"
        className={styles["results-head"]}
      >
        {`「${word}」で探した結果`}
      </Text>
      {hits.length === 0 ? (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["results-empty"]}
        >
          当たる設定が無い
        </Text>
      ) : (
        <ul className={styles["result-list"]}>
          {hits.map((entry) => (
            <li key={entry.itemKey}>
              <button
                type="button"
                className={styles["result"]}
                onClick={() => {
                  onPick({ faceKey: entry.faceKey, itemKey: entry.itemKey })
                }}
              >
                <span className={styles["result-name"]}>
                  <Highlighted text={entry.label} word={word} />
                </span>
                <span className={styles["result-note"]}>
                  {SETTING_FACE_LABEL[entry.faceKey]}
                  {entry.group !== undefined && (
                    <>
                      {" › "}
                      <Highlighted text={SETTING_GROUP_HEADING[entry.group].label} word={word} />
                    </>
                  )}
                  {" — "}
                  <Highlighted text={entry.description} word={word} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SelectedFace(props: {
  readonly face: Face
  readonly settings: ScreenNavSettingsProps["settings"]
}): ReactElement {
  const { face, settings } = props
  const stateFilePath = useStateFilePath()
  const store = {
    group: face.group,
    store: face.store === STATE_FILE ? stateFilePath : face.store,
  }
  if (face.foot === "own") {
    return <face.Body title={face.label} store={store} />
  }
  const reset = settings.pageReset[face.key]
  return (
    <ScreenNavSettingsFaceFrame
      title={face.label}
      store={store}
      saveNotice={settings.saveNotice}
      foot={
        <Button
          variant="secondary"
          size="label"
          pressed="none"
          disabled={reset.count === 0}
          disclosure={{ kind: "none" }}
          className={styles["reset"]}
          onClick={reset.onReset}
        >
          {`このページを既定に戻す（${String(reset.count)}件）`}
        </Button>
      }
    >
      <face.Body settings={settings} />
    </ScreenNavSettingsFaceFrame>
  )
}
