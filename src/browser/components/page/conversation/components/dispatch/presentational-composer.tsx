// 入力欄本体の器。
// 広い画面は殻（`<ComposerShell>`）の中に、添付の札・添えなかった分の知らせ・入力欄のサーフェス（`<textarea>` かマークダウンエディタ）と補完の候補一覧・道具（ファイル・`/`・`@`・面の切り替えのボタン）と、仕切りを挟んでモデル・effort・許可モードの札・「新規」と送信⇄中断の <TurnStatus> を並べる。
// 狭い画面（760px 以下）は殻を使わず、欄の下の1行に ＋・同じ札・送る（止める）を置く。

import clsx from "clsx"
import { AtSign, Heading, Paperclip, Plus, Slash } from "lucide-react"
import type { ReactElement } from "react"

import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../shared/session-driver/prompt-attachment.ts"
import { MapBoxBadge } from "../../../../../features/architecture-map/map-box-badge.tsx"
import { RunSettingGroup } from "../../../../../features/run-setting/run-setting-group.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { ComposerShell } from "../../../../ui/composer-shell/composer-shell.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { PromptAttachmentChips } from "../prompt-image/prompt-image.tsx"
import { CommandSuggestions } from "./command-suggestion-list.tsx"
import { ComposerBandRow } from "./composer-band-row.tsx"
import { MarkdownSurface } from "./deferred-markdown-surface.tsx"
import styles from "./dispatch.module.css"
import { FileSuggestions } from "./file-suggestion-list.tsx"
import { NEW_SESSION_LABEL, type ComposerModel } from "./hooks/use-composer.ts"
import { PhoneComposerBox } from "./phone-composer-box.tsx"
import { TextAreaSurface } from "./text-area-surface.tsx"
import { TurnStatus } from "./turn-status.tsx"

type PresentationalComposerProps = ComposerModel

/**
 * props はここだけ分解して受ける。
 * ref を持つ入れ物を `props.input.surfaceRef` の形で描画中に読むと、lint の `react(refs)` が落ちるため。
 */
export function PresentationalComposer({
  input: { surfaceRef, placeholder, label, draft, onChange, onKeyDown },
  modeSwitch: { mode, onToggle: onToggleMode },
  suggestion: { suggestions, selectedIndex, onSelect: onSelectSuggestion },
  mapBox,
  promptAttachment: {
    fileInputRef,
    images,
    documents,
    dropNotice,
    filesOver,
    onRemoveImage,
    onRemoveDocument,
    onPaste,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
    onPickFiles,
    onFilesChosen,
  },
  attachmentHeldNotice,
  band,
  answering,
  phone,
  onSubmit,
  onInsertTrigger,
  newSession,
}: PresentationalComposerProps): ReactElement {
  const chips = (
    <PromptAttachmentChips
      images={images}
      documents={documents}
      onRemoveImage={onRemoveImage}
      onRemoveDocument={onRemoveDocument}
    />
  )
  const attachmentsFull = images.length + documents.length >= MAX_PROMPT_ATTACHMENTS
  const attachLabel = attachmentsFull ? ATTACHMENTS_FULL_LABEL : ATTACH_LABEL
  const input = (
    <VStack
      element="div"
      name={{ kind: "none" }}
      gap="none"
      align="stretch"
      justify="start"
      wrap="nowrap"
      className={styles["dispatch-text-wrap"]}
    >
      {mapBox.badge !== undefined && (
        <MapBoxBadge badge={mapBox.badge} onRemove={mapBox.onRemove} />
      )}
      {chips}
      {dropNotice !== undefined && (
        <Text
          element="p"
          size="secondary"
          tone="state-warn"
          weight="inherit"
          className={styles["dispatch-drop-notice"]}
        >
          <span role="status">{dropNotice}</span>
        </Text>
      )}
      {attachmentHeldNotice !== undefined && (
        <Text
          element="p"
          size="secondary"
          tone="state-warn"
          weight="inherit"
          className={styles["dispatch-drop-notice"]}
        >
          <span role="status">{attachmentHeldNotice}</span>
        </Text>
      )}
      {(mode === "plain" || phone) && (
        <TextAreaSurface
          ref={surfaceRef}
          initialDraft={draft}
          placeholder={placeholder}
          label={label}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
      )}
      {mode === "markdown" && !phone && (
        <MarkdownSurface
          ref={surfaceRef}
          initialDraft={draft}
          placeholder={placeholder}
          label={label}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
      )}
      {suggestions.kind === "command" && (
        <CommandSuggestions
          matches={suggestions.matches}
          selectedIndex={selectedIndex}
          onSelect={onSelectSuggestion}
        />
      )}
      {suggestions.kind === "file" && (
        <FileSuggestions
          matches={suggestions.matches}
          omittedCount={suggestions.omittedCount}
          selectedIndex={selectedIndex}
          onSelect={onSelectSuggestion}
        />
      )}
    </VStack>
  )
  const tools = (
    <>
      <Button
        variant="ghost"
        size="action"
        pressed="none"
        disabled={attachmentsFull}
        ariaLabel={attachLabel}
        disclosure={{ kind: "none" }}
        title={attachmentsFull ? attachLabel : ATTACH_TITLE}
        className={styles["dispatch-tool"]}
        onClick={onPickFiles}
      >
        <Paperclip size={TOOL_ICON_SIZE} strokeWidth={1.8} />
      </Button>
      <Button
        variant="ghost"
        size="action"
        pressed="none"
        disabled={false}
        ariaLabel="コマンドを補完する"
        disclosure={{ kind: "none" }}
        title="コマンドを補完する"
        className={styles["dispatch-tool"]}
        onClick={() => onInsertTrigger("/")}
      >
        <Slash size={TOOL_ICON_SIZE} strokeWidth={1.8} />
      </Button>
      <Button
        variant="ghost"
        size="action"
        pressed="none"
        disabled={false}
        ariaLabel="ファイルを補完する"
        disclosure={{ kind: "none" }}
        title="ファイルを補完する"
        className={styles["dispatch-tool"]}
        onClick={() => onInsertTrigger("@")}
      >
        <AtSign size={TOOL_ICON_SIZE} strokeWidth={1.8} />
      </Button>
      <Button
        variant="ghost"
        size="action"
        pressed={mode === "markdown" ? "on" : "off"}
        disabled={false}
        ariaLabel="マークダウンエディタで書く"
        disclosure={{ kind: "none" }}
        title="マークダウンエディタで書く"
        className={styles["dispatch-tool"]}
        onClick={onToggleMode}
      >
        <Heading size={TOOL_ICON_SIZE} strokeWidth={1.8} />
      </Button>
      <input ref={fileInputRef} type="file" multiple hidden onChange={onFilesChosen} />
    </>
  )
  const turnStatus = (
    <div className={styles["dispatch-toolbar-end"]}>
      <TurnStatus
        betweenElapsedAndAction={
          <Button
            variant={answering && phone ? "warning" : "secondary"}
            size="secondary"
            pressed="none"
            disabled={newSession.disabled}
            ariaLabel={NEW_SESSION_LABEL}
            disclosure={{ kind: "none" }}
            title={newSession.title}
            className={styles["dispatch-new-session"]}
            onClick={newSession.onStart}
          >
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            <span className={styles["dispatch-new-session-label"]}>新規</span>
          </Button>
        }
      />
    </div>
  )
  return (
    <form
      className={clsx(
        styles["dispatch-form"],
        answering && styles["is-answering"],
        filesOver && styles["is-files-over"],
      )}
      onSubmit={onSubmit}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <ComposerBandRow band={band} />
      {phone ? (
        <>
          <PhoneComposerBox
            surfaceRef={surfaceRef}
            onPickFiles={onPickFiles}
            onInsertTrigger={onInsertTrigger}
            attachmentsFull={attachmentsFull}
            attachFullLabel={ATTACHMENTS_FULL_LABEL}
          >
            {input}
          </PhoneComposerBox>
          <div className={styles["dispatch-toolbar"]}>
            {tools}
            {turnStatus}
          </div>
        </>
      ) : (
        <ComposerShell
          input={input}
          tools={
            <>
              {tools}
              <span className={styles["dispatch-tool-divider"]} aria-hidden="true" />
              <RunSettingGroup />
            </>
          }
          actions={turnStatus}
          className={styles["dispatch-shell"]}
        />
      )}
    </form>
  )
}

const ATTACH_LABEL = "ファイルを添える"
const ATTACH_TITLE = `${ATTACH_LABEL}（ファイルは貼り付けかドロップでも）`
const ATTACHMENTS_FULL_LABEL = `添付は${String(MAX_PROMPT_ATTACHMENTS)}件まで（外すと添えられる）`
/** 道具の口の絵の一辺（px）。口どうしで揃える。 */
const TOOL_ICON_SIZE = 18
