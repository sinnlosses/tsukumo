// 見本帳の `ui/` の節のうち、重なる面の部品（Dialog・BoardDialog・ConfirmDialog・BottomSheet・CommandPalette・Menu・OptionMenu・Popover・ImageZoom）。開くボタンを置き、押すと出る。

import { useRef, useState, type ReactElement } from "react"

import { ActionBand } from "../../ui/action-band/action-band.tsx"
import { BoardDialog, BoardFilterBar } from "../../ui/board-dialog/board-dialog.tsx"
import { BottomSheet } from "../../ui/bottom-sheet/bottom-sheet.tsx"
import { Button } from "../../ui/button/button.tsx"
import {
  CommandPalette,
  type CommandPaletteRow,
} from "../../ui/command-palette/command-palette.tsx"
import { ConfirmDialog, ConfirmDialogCode } from "../../ui/confirm-dialog/confirm-dialog.tsx"
import { Dialog } from "../../ui/dialog/dialog.tsx"
import { HoverCard } from "../../ui/hover-card/hover-card.tsx"
import { ImageZoom } from "../../ui/image-zoom/image-zoom.tsx"
import { KeyHint } from "../../ui/key-hint/key-hint.tsx"
import { Menu, type MenuItem } from "../../ui/menu/menu.tsx"
import { OptionMenu } from "../../ui/option-menu/option-menu.tsx"
import { Popover } from "../../ui/popover/popover.tsx"
import { StatusDot } from "../../ui/status-dot/status-dot.tsx"
import { Text } from "../../ui/text/text.tsx"
import { Tooltip } from "../../ui/tooltip/tooltip.tsx"
import styles from "./design.module.css"
import { Group } from "./ui-gallery-group.tsx"

const SAMPLE_IMAGE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#8aa"/><circle cx="160" cy="90" r="50" fill="#fff"/></svg>',
  )

const MENU_ITEMS = [
  {
    kind: "item",
    key: "a",
    label: "操作その1",
    tone: "default",
    disabled: false,
    separatorBefore: false,
    onSelect: () => {},
  },
  {
    kind: "item",
    key: "b",
    label: "押せない操作",
    tone: "default",
    disabled: true,
    separatorBefore: false,
    onSelect: () => {},
  },
  {
    kind: "item",
    key: "c",
    label: "消す操作",
    tone: "danger",
    disabled: false,
    separatorBefore: true,
    onSelect: () => {},
  },
] as const satisfies readonly MenuItem[]

const BOARD_FILTERS = [
  { value: "all", label: "すべて", count: 3 },
  { value: "a", label: "種類その1", count: 2 },
  { value: "b", label: "種類その2", count: 1 },
] as const

const BOARD_KEYS = [
  { keys: "↑↓", label: "選ぶ" },
  { keys: "Esc", label: "閉じる" },
]

const PALETTE_ROWS = [
  { id: "a", label: "操作その1", group: "操作", keys: "mod+k", hiddenUntilTyped: false },
  { id: "b", label: "操作その2", group: "操作", hiddenUntilTyped: false },
  { id: "c", label: "画面その1", group: "画面へ移る", hiddenUntilTyped: false },
] as const satisfies readonly CommandPaletteRow[]

export function OverlayGroups(): ReactElement {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  return (
    <>
      <Group title="Dialog（開くと出る）" parts={["dialog"]}>
        <Opener label="Dialog を開く" onOpen={() => setDialogOpen(true)} />
        <Dialog
          open={dialogOpen}
          ariaLabel="見本のダイアログ"
          backdrop="dim"
          placement={{ kind: "auto" }}
          onClose={() => setDialogOpen(false)}
          className={styles["design-dialog"]}
        >
          <Text element="p" size="body" tone="ink" weight="normal" className="">
            ダイアログの中身（架空の短い文）
          </Text>
          <CloseButton onClose={() => setDialogOpen(false)} />
        </Dialog>
      </Group>
      <Group
        title="BoardDialog・BoardFilterBar・ActionBand・KeyHint（一覧モードの器。開くと出る）"
        parts={["board-dialog", "action-band", "key-hint"]}
      >
        <BoardDialogSample />
      </Group>
      <Group title="ConfirmDialog（開くと出る）" parts={["confirm-dialog"]}>
        <Opener label="ConfirmDialog を開く" onOpen={() => setConfirmOpen(true)} />
        {confirmOpen && (
          <ConfirmDialog
            ariaLabel="見本の確認"
            heading="架空の操作を実行しますか"
            note={
              <>
                <ConfirmDialogCode>架空の文面</ConfirmDialogCode> が実行されます。
              </>
            }
            cancelLabel="キャンセル"
            confirm={{ label: "実行する", tone: "default", onPress: () => setConfirmOpen(false) }}
            onClose={() => setConfirmOpen(false)}
          />
        )}
      </Group>
      <Group title="BottomSheet（狭い画面で開くと出る）" parts={["bottom-sheet"]}>
        <Opener label="BottomSheet を開く" onOpen={() => setSheetOpen(true)} />
        <BottomSheet
          open={sheetOpen}
          contentKey="design"
          ariaLabel="見本の板"
          onClose={() => setSheetOpen(false)}
          header={
            <Text element="span" size="body" tone="ink" weight="bold" className="">
              板の頭
            </Text>
          }
          footer={{ kind: "shown", node: <CloseButton onClose={() => setSheetOpen(false)} /> }}
        >
          <Text element="p" size="body" tone="ink" weight="normal" className="">
            板の中身（760px 以下の幅でだけ開いたままになる）
          </Text>
        </BottomSheet>
      </Group>
      <Group title="CommandPalette（開くと出る）" parts={["command-palette"]}>
        <Opener label="CommandPalette を開く" onOpen={() => setPaletteOpen(true)} />
        <CommandPalette
          open={paletteOpen}
          ariaLabel="見本のコマンドパレット"
          placeholder="操作を探す"
          searchLabel="操作を探す"
          emptyText="当たる操作が無い"
          rows={PALETTE_ROWS}
          onClose={() => setPaletteOpen(false)}
          onRun={() => {}}
        />
      </Group>
      <Group title="Menu（開くと出る）" parts={["menu"]}>
        <Menu triggerLabel="見本のメニュー" disabled={false} items={MENU_ITEMS} className="" />
        <Menu triggerLabel="押せないメニュー" disabled={true} items={MENU_ITEMS} className="" />
      </Group>
      <Group title="OptionMenu（1つを選ぶ一覧。開くと出る）" parts={["option-menu"]}>
        <OptionMenuSample presentation="popover" />
        <OptionMenuSample presentation="bottom-sheet" />
      </Group>
      <Group title="Popover（口の下に重なって出る）" parts={["popover"]}>
        <PopoverSample />
      </Group>
      <Group title="Tooltip（ホバー・フォーカスで出る）" parts={["tooltip"]}>
        <Tooltip content="口に出す一行" placement="below">
          <Button
            variant="secondary"
            size="action"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className=""
            onClick={() => {}}
          >
            Tooltip の口
          </Button>
        </Tooltip>
      </Group>
      <Group title="HoverCard（ホバー・フォーカスで出る札）" parts={["hover-card"]}>
        <HoverCard kind="札の頭の淡い1行" text="札の本文。長いと折り返す。" placement="below">
          <Button
            variant="secondary"
            size="action"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className=""
            onClick={() => {}}
          >
            HoverCard の口
          </Button>
        </HoverCard>
      </Group>
      <Group title="ImageZoom（開くと出る）" parts={["image-zoom"]}>
        <Opener label="ImageZoom を開く" onOpen={() => setZoomOpen(true)} />
        {zoomOpen && (
          <ImageZoom
            src={SAMPLE_IMAGE}
            alt="見本の絵"
            size="original"
            fallback={{ kind: "none" }}
            onClose={() => setZoomOpen(false)}
          />
        )}
      </Group>
    </>
  )
}

function BoardDialogSample(): ReactElement {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<(typeof BOARD_FILTERS)[number]["value"]>("all")
  const frameRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <Opener label="BoardDialog を開く" onOpen={() => setOpen(true)} />
      <BoardDialog
        open={open}
        title="見本の一覧"
        listed={{
          kind: "some",
          total: 3,
          search: {
            label: "見本を探す",
            placeholder: "言葉で探す",
            query,
            listId: "design-board-list",
            onQueryChange: setQuery,
            onKeyDown: () => undefined,
          },
        }}
        frameRef={frameRef}
        onKeyDown={() => undefined}
        onClose={() => setOpen(false)}
      >
        <BoardFilterBar
          label="見本を絞る"
          value={filter}
          items={BOARD_FILTERS}
          onChange={setFilter}
        />
        <div id="design-board-list" className={styles["design-board-body"]}>
          <Text element="p" size="body" tone="ink" weight="normal" className="">
            頭の下の中身（架空の短い文）
          </Text>
        </div>
        <ActionBand>
          <KeyHint keys={BOARD_KEYS} />
        </ActionBand>
      </BoardDialog>
    </>
  )
}

const OPTION_MENU_OPTIONS = [
  { key: "a", label: "選択肢その1", description: "2行目の説明", tone: "accent" },
  { key: "b", label: "選択肢その2", description: "", tone: "ok" },
] as const

function OptionMenuSample(props: {
  readonly presentation: "popover" | "bottom-sheet"
}): ReactElement {
  const [selectedKey, setSelectedKey] = useState<string>(OPTION_MENU_OPTIONS[0].key)
  const label = props.presentation === "popover" ? "重なる一覧" : "下から上がる板"
  return (
    <OptionMenu
      label={`見本の${label}`}
      triggerLabel={`見本の${label}（いま ${selectedKey}）`}
      trigger={`${label}: ${selectedKey}`}
      presentation={props.presentation}
      items={OPTION_MENU_OPTIONS.map((option) => ({
        key: option.key,
        mark: <StatusDot tone={option.tone} label={option.label} />,
        label: option.label,
        description: option.description,
        selected: option.key === selectedKey,
        onSelect: () => setSelectedKey(option.key),
      }))}
      className=""
    />
  )
}

function PopoverSample(): ReactElement {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button
        variant="secondary"
        size="action"
        pressed="none"
        disabled={false}
        disclosure={{
          kind: "popover",
          popup: "none",
          ref: anchorRef,
          expanded: open,
          controls: "design-popover",
        }}
        className=""
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        Popover を開く
      </Button>
      <Popover
        open={open}
        anchorRef={anchorRef}
        ariaLabel="見本の面"
        width={280}
        placement={{ kind: "below", alignment: "start" }}
        onClose={() => setOpen(false)}
        className={styles["design-popover"]}
      >
        <Text element="p" size="body" tone="ink" weight="normal" className="">
          面の中身（外を押す・Esc・口をもう一度押すと閉じる）
        </Text>
      </Popover>
    </>
  )
}

function Opener(props: { readonly label: string; readonly onOpen: () => void }): ReactElement {
  return (
    <Button
      variant="secondary"
      size="action"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "dialog" }}
      className=""
      onClick={props.onOpen}
    >
      {props.label}
    </Button>
  )
}

function CloseButton(props: { readonly onClose: () => void }): ReactElement {
  return (
    <Button
      variant="secondary"
      size="secondary"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      className=""
      onClick={props.onClose}
    >
      閉じる
    </Button>
  )
}
