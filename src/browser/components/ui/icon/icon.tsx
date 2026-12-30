// 操作の口に添える線のアイコン。絵は lucide-react で、描くのは Astryx の `Icon`。大きさ（sm）と線の太さをここで揃える。
// 読み上げの名前は口の側が持つので、ここは絵だけ。線の色は読み手の `currentColor`。

import { Icon } from "@astryxdesign/core/Icon"
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  CirclePause,
  CircleQuestionMark,
  CircleX,
  Coins,
  Copy,
  ExternalLink,
  FileText,
  FolderPlus,
  GitBranch,
  Hourglass,
  Inbox,
  Infinity as InfinityGlyph,
  List,
  ListChecks,
  Maximize2,
  MessageCircle,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
  Trash2,
  Trophy,
  Upload,
  Undo2,
  UserRound,
  X,
  Zap,
} from "lucide-react"
import type { ReactElement } from "react"

/** 受付（受け箱）。 */
export function InboxIcon(): ReactElement {
  return <Icon icon={Inbox} {...ICON_ATTRIBUTES} />
}

/** 差し替える（上向きの矢印と下の線）。 */
export function UploadIcon(): ReactElement {
  return <Icon icon={Upload} {...ICON_ATTRIBUTES} />
}

/** 消す（くず入れ）。 */
export function TrashIcon(): ReactElement {
  return <Icon icon={Trash2} {...ICON_ATTRIBUTES} />
}

/** 足す・作る（十字）。 */
export function PlusIcon(): ReactElement {
  return <Icon icon={Plus} {...ICON_ATTRIBUTES} />
}

/** プロジェクトを加える（十字の入ったフォルダ）。 */
export function FolderPlusIcon(): ReactElement {
  return <Icon icon={FolderPlus} {...ICON_ATTRIBUTES} />
}

/** 作業ツリー（枝分かれした線）。 */
export function BranchIcon(): ReactElement {
  return <Icon icon={GitBranch} {...ICON_ATTRIBUTES} />
}

/** 切り替える（左右の矢印）。 */
export function SwitchIcon(): ReactElement {
  return <Icon icon={ArrowLeftRight} {...ICON_ATTRIBUTES} />
}

/** 名乗りを変える（鉛筆）。 */
export function PencilIcon(): ReactElement {
  return <Icon icon={Pencil} {...ICON_ATTRIBUTES} />
}

/** 読み取る（本）。 */
export function ReadIcon(): ReactElement {
  return <Icon icon={BookOpen} {...ICON_ATTRIBUTES} />
}

/** 実行する（端末のプロンプト）。 */
export function RunIcon(): ReactElement {
  return <Icon icon={Terminal} {...ICON_ATTRIBUTES} />
}

/** 取り直す（円を巡る矢印）。 */
export function RefreshIcon(): ReactElement {
  return <Icon icon={RefreshCw} {...ICON_ATTRIBUTES} />
}

/** 始める・進む（右向きの矢印）。 */
export function ArrowRightIcon(): ReactElement {
  return <Icon icon={ArrowRight} {...ICON_ATTRIBUTES} />
}

/** 広げる（四隅を指す矢印）。 */
export function MaximizeIcon(): ReactElement {
  return <Icon icon={Maximize2} {...ICON_ATTRIBUTES} />
}

/** 末尾へ送る（下向きの矢印）。 */
export function ArrowDownIcon(): ReactElement {
  return <Icon icon={ArrowDown} {...ICON_ATTRIBUTES} />
}

/** ファイルに保存する（下線へ向かう下向きの矢印）。 */
export function SaveFileIcon(): ReactElement {
  return <Icon icon={ArrowDownToLine} {...ICON_ATTRIBUTES} />
}

/** 一覧から選ぶ（行の並び）。 */
export function ListIcon(): ReactElement {
  return <Icon icon={List} {...ICON_ATTRIBUTES} />
}

/** 左の列を開く・畳む（左を仕切った四角）。 */
export function SidebarIcon(): ReactElement {
  return <Icon icon={PanelLeft} {...ICON_ATTRIBUTES} />
}

/** 前のやり取りへ戻る（左回りの矢印）。 */
export function HistoryIcon(): ReactElement {
  return <Icon icon={RotateCcw} {...ICON_ATTRIBUTES} />
}

/** 仕事の口（かばん）。 */
export function WorkIcon(): ReactElement {
  return <Icon icon={Briefcase} {...ICON_ATTRIBUTES} />
}

/** 雑談の口（吹き出し）。 */
export function ChatIcon(): ReactElement {
  return <Icon icon={MessageCircle} {...ICON_ATTRIBUTES} />
}

/** キャラクターの口（人影）。 */
export function CharacterIcon(): ReactElement {
  return <Icon icon={UserRound} {...ICON_ATTRIBUTES} />
}

/** トークンの口（硬貨）。 */
export function TokenIcon(): ReactElement {
  return <Icon icon={Coins} {...ICON_ATTRIBUTES} />
}

/** 成果の口（トロフィー）。 */
export function AchievementIcon(): ReactElement {
  return <Icon icon={Trophy} {...ICON_ATTRIBUTES} />
}

/** レポートの口（字の入った紙）。 */
export function ReportIcon(): ReactElement {
  return <Icon icon={FileText} {...ICON_ATTRIBUTES} />
}

/** 輪（空の円）。 */
export function CircleIcon(): ReactElement {
  return <Icon icon={Circle} {...ICON_ATTRIBUTES} />
}

/** 中を塗った円（円の中の点）。 */
export function CircleDotIcon(): ReactElement {
  return <Icon icon={CircleDot} {...ICON_ATTRIBUTES} />
}

/** 砂時計。 */
export function HourglassIcon(): ReactElement {
  return <Icon icon={Hourglass} {...ICON_ATTRIBUTES} />
}

/** 円に横線（該当なし）。状態の図柄の1つなので、色と読み上げの名前を持つ。 */
export function CircleMinusIcon(props: { readonly label: string }): ReactElement {
  return <Icon icon={CircleMinus} {...ICON_ATTRIBUTES} color="disabled" label={props.label} />
}

/** 円に二本線。 */
export function CirclePauseIcon(): ReactElement {
  return <Icon icon={CirclePause} {...ICON_ATTRIBUTES} />
}

/** 破線の輪。 */
export function CircleDashedIcon(): ReactElement {
  return <Icon icon={CircleDashed} {...ICON_ATTRIBUTES} />
}

/** 円にチェック。 */
export function CircleCheckIcon(): ReactElement {
  return <Icon icon={CircleCheck} {...ICON_ATTRIBUTES} />
}

/** 円に×。 */
export function CircleXIcon(): ReactElement {
  return <Icon icon={CircleX} {...ICON_ATTRIBUTES} />
}

/** 頼む・送る（上向きの矢印。入力欄の送信と同じ絵）。 */
export function SendIcon(): ReactElement {
  return <Icon icon={ArrowUp} {...ICON_ATTRIBUTES} />
}

/** 選んだ印（チェック）。 */
export function CheckIcon(): ReactElement {
  return <Icon icon={Check} {...ICON_ATTRIBUTES} />
}

/** 仕分ける（チェックの並んだ一覧）。 */
export function ListChecksIcon(): ReactElement {
  return <Icon icon={ListChecks} {...ICON_ATTRIBUTES} />
}

/** 閉じる（×）。 */
export function CloseIcon(): ReactElement {
  return <Icon icon={X} {...ICON_ATTRIBUTES} />
}

/** 写す（重なった四角）。 */
export function CopyIcon(): ReactElement {
  return <Icon icon={Copy} {...ICON_ATTRIBUTES} />
}

/** 外のページを開く（四角から出る矢印）。 */
export function ExternalLinkIcon(): ReactElement {
  return <Icon icon={ExternalLink} {...ICON_ATTRIBUTES} />
}

/** 戻る（左向きの山形）。 */
export function ChevronLeftIcon(): ReactElement {
  return <Icon icon={ChevronLeft} {...ICON_ATTRIBUTES} />
}

/** 先へ進む（右向きの山形）。 */
export function ChevronRightIcon(): ReactElement {
  return <Icon icon={ChevronRight} {...ICON_ATTRIBUTES} />
}

/** ループで回せる（∞）。 */
export function InfinityIcon(): ReactElement {
  return <Icon icon={InfinityGlyph} {...ICON_ATTRIBUTES} />
}

/** エピック（稲妻）。小さい字の頭に添えるので、大きさを字に合わせる。 */
export function EpicIcon(): ReactElement {
  return <Icon icon={Zap} {...ICON_ATTRIBUTES} size="xsm" />
}

/** 探す（虫眼鏡）。 */
export function SearchIcon(): ReactElement {
  return <Icon icon={Search} {...ICON_ATTRIBUTES} />
}

/** 円に感嘆符。 */
export function CircleAlertIcon(): ReactElement {
  return <Icon icon={CircleAlert} {...ICON_ATTRIBUTES} />
}

/** ピン留め（画鋲）。 */
export function PinIcon(): ReactElement {
  return <Icon icon={Pin} {...ICON_ATTRIBUTES} />
}

/** 元の場所へ戻る（左へ折り返す矢印）。 */
export function ReturnIcon(): ReactElement {
  return <Icon icon={Undo2} {...ICON_ATTRIBUTES} />
}

/** 答えの出ていない問い（円に疑問符）。注記の見出しに置くので、大きさは Astryx の Banner の図柄（md）に合わせる。 */
export function AskIcon(): ReactElement {
  return <Icon icon={CircleQuestionMark} {...ICON_ATTRIBUTES} size="md" />
}

const ICON_ATTRIBUTES = { size: "sm", strokeWidth: 1.9 } as const
