// 狭い画面（760px 以下）の入力欄の箱と、下の1行の ＋ の面。
// ＋ の面の開閉はこの部品が描かれているあいだだけ持ち、広い画面へ切り替わって外れると畳まれる。

import { Plus } from "lucide-react"
import { useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react"

import { RunSettingGroup } from "../../../../../features/run-setting/run-setting-group.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import styles from "./dispatch.module.css"
import type { ComposerSurface } from "./domain/composer-surface.ts"
import type { CompletionTrigger } from "./hooks/use-suggestion.ts"
import { PhoneTurnAction } from "./turn-status.tsx"

type PhoneAttachProps = {
  readonly surfaceRef: RefObject<ComposerSurface | null>
  readonly onPickFiles: () => void
  readonly onInsertTrigger: (trigger: CompletionTrigger) => void
  readonly attachmentsFull: boolean
  readonly attachFullLabel: string
}

/** 欄を箱にし、下の1行の左に ＋ とモデル・effort・許可モードの札、右端に送る（止める）を置く。 */
export function PhoneComposerBox({
  surfaceRef,
  onPickFiles,
  onInsertTrigger,
  attachmentsFull,
  attachFullLabel,
  children,
}: PhoneAttachProps & { readonly children: ReactNode }): ReactElement {
  return (
    <div className={styles["dispatch-phone-box"]}>
      {children}
      <div className={styles["dispatch-phone-row"]}>
        <PhoneAttach
          surfaceRef={surfaceRef}
          onPickFiles={onPickFiles}
          onInsertTrigger={onInsertTrigger}
          attachmentsFull={attachmentsFull}
          attachFullLabel={attachFullLabel}
        />
        <RunSettingGroup />
        <PhoneTurnAction />
      </div>
    </div>
  )
}

/** 入力欄の左の ＋ と、押すと欄の上に開く3行の面。上限のときは「ファイルを添える」を押せなくし、フォーカスは押せる最初の行へ置く。 */
function PhoneAttach({
  surfaceRef,
  onPickFiles,
  onInsertTrigger,
  attachmentsFull,
  attachFullLabel,
}: PhoneAttachProps): ReactElement {
  const [open, setOpen] = useState(false)
  const attachRef = useRef<HTMLButtonElement>(null)
  const dismiss = () => {
    setOpen(false)
    attachRef.current?.focus()
  }
  const choose = (action: () => void) => () => {
    setOpen(false)
    action()
    surfaceRef.current?.focus()
  }
  return (
    <>
      <Button
        variant="outline"
        size="label"
        pressed="none"
        disabled={false}
        ariaLabel={ATTACH_LABEL}
        disclosure={{ kind: "popover", popup: "none", ref: attachRef, expanded: open }}
        className={styles["phone-attach"] ?? ""}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
      </Button>
      {open && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className={styles["phone-attach-cover"]}
            onClick={dismiss}
          />
          <div
            role="group"
            aria-label={ATTACH_LABEL}
            className={styles["phone-attach-sheet"]}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation()
                dismiss()
              }
            }}
          >
            <Surface
              tone="surface"
              space="none"
              radius="xl"
              shadow="none"
              className={styles["phone-attach-sheet-face"]}
            >
              <RowButton
                hover="self"
                className={styles["phone-attach-row"] ?? ""}
                disabled={attachmentsFull}
                autoFocus={!attachmentsFull}
                onClick={choose(onPickFiles)}
              >
                {attachmentsFull ? attachFullLabel : "ファイルを添える"}
              </RowButton>
              <RowButton
                hover="self"
                className={styles["phone-attach-row"] ?? ""}
                autoFocus={attachmentsFull}
                onClick={choose(() => onInsertTrigger("/"))}
              >
                / コマンド
              </RowButton>
              <RowButton
                hover="self"
                className={styles["phone-attach-row"] ?? ""}
                onClick={choose(() => onInsertTrigger("@"))}
              >
                @ ファイル
              </RowButton>
            </Surface>
          </div>
        </>
      )}
    </>
  )
}

const ATTACH_LABEL = "添える"
