import type * as React from 'react';
import type { ReactNode, CSSProperties, InputHTMLAttributes, ButtonHTMLAttributes } from 'react';

export type Hue = 'mint' | 'sky' | 'iris' | 'orchid' | 'coral' | 'apricot' | 'butter' | 'neutral';
/** A name from Nacre.iconNames */
export type IconName = string;

export interface MenuItem {
  type?: 'separator' | 'heading' | 'quick';
  id?: string; label?: string; icon?: IconName; hue?: Hue; shortcut?: string;
  checked?: boolean; radio?: boolean; disabled?: boolean; danger?: boolean;
  /** Submenu, or the actions of a quick row */
  items?: MenuItem[];
  onSelect?: (item: MenuItem) => void;
}
export interface BackdropProps { children?: ReactNode; drift?: boolean; className?: string; style?: CSSProperties }
export interface AppFrameProps { topBar: ReactNode; ribbon?: ReactNode; statusBar?: ReactNode; aside?: ReactNode; asideWidth?: number; asideSide?: 'left' | 'right'; asideFill?: boolean; asideOpen?: boolean; asideLabel?: string; drift?: boolean; children: ReactNode; className?: string; style?: CSSProperties }
/** AppFrame with asideSide="left" and asideFill */
export interface NavFrameProps extends AppFrameProps {}
export interface TreeNode {
  /** Unique in the whole tree */
  id: string | number; label: string; icon?: IconName; iconOpen?: IconName; hue?: Hue; meta?: string | number; disabled?: boolean;
  /** Present = branch, absent = leaf */
  items?: TreeNode[];
  /** Overrides the tree's menu; null = no menu */
  menu?: MenuItem[] | ((node: TreeNode) => MenuItem[] | null) | null;
}
export interface TreeViewProps { label: string; items: TreeNode[]; selected?: TreeNode['id'] | null; onSelect?: (leaf: TreeNode) => void; expanded?: TreeNode['id'][]; defaultExpanded?: TreeNode['id'][]; onExpandedChange?: (ids: TreeNode['id'][]) => void; menu?: MenuItem[] | ((node: TreeNode) => MenuItem[] | null) }
export type MarkdownCommand = 'bold' | 'italic' | 'strike' | 'code' | 'heading' | 'list' | 'quote' | 'indent' | 'outdent' | 'link' | 'image' | 'codeBlock' | 'rule' | 'newTable' | 'table' | 'align' | 'undo' | 'redo';
export interface MarkdownState { line: number; column: number; heading: number; bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean; codeBlock?: boolean; quote?: boolean; list?: 'ul' | 'ol' | 'task' | null; table?: boolean; tableAlign?: 'left' | 'center' | 'right' | null; tableHead?: boolean }
export interface MarkdownController {
  state: MarkdownState;
  /** heading: 0-6. list: ul, ol, task. newTable: columns. table: row, column, deleteRow, deleteColumn, tidy. align: left, center, right */
  run: (command: MarkdownCommand, arg?: string | number) => void;
  focus: () => void;
  /** Reading position, 0 to 1. Set current to 0 when changing document */
  scroll: { current: number };
}
export declare function useMarkdownEditor(): MarkdownController;
export declare function markdownGroups(editor: MarkdownController, options?: { reading?: boolean; onReading?: (reading: boolean) => void }): RibbonTab['groups'];
export declare function markdownTableTab(editor: MarkdownController, options?: { reading?: boolean }): RibbonTab | null;
export declare function countWords(text: string): number;
export interface MarkdownEditorProps { value: string; onChange: (value: string) => void; editor?: MarkdownController; label?: string; placeholder?: string; readOnly?: boolean; hidden?: boolean; autoFocus?: boolean; spellCheck?: boolean }
export interface MarkdownViewProps { value: string; label?: string; editor?: MarkdownController; resolveUrl?: (url: string, kind: 'link' | 'image') => string; hidden?: boolean }
export interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> { label: string; hideLabel?: boolean; hint?: string; error?: string; areaRef?: React.Ref<HTMLTextAreaElement> }
/** 'YYYY-MM-DD', local time */
export type DayKey = string;
export interface CalendarMark { id: string; label: string; icon: IconName; hue: Hue }
/** Only what was changed by hand: a mark id with true or false, and the note */
export interface CalendarDay { rest?: boolean; remote?: boolean; away?: boolean; note?: string; [mark: string]: boolean | string | undefined }
export interface CalendarProps {
  days?: Record<DayKey, CalendarDay>; onDayChange?: (day: DayKey, change: CalendarDay) => void;
  /** 'YYYY-MM' */
  month?: string; defaultMonth?: string; onMonthChange?: (month: string) => void;
  locale?: string; weekStart?: 0 | 1; today?: DayKey; label?: string;
  /** Lowest priority first */
  marks?: CalendarMark[];
  defaults?: (day: DayKey) => string[];
}
export declare function calendarMarks(locale?: string): CalendarMark[];
export declare function activeMarks(day: DayKey, data?: CalendarDay, options?: { marks?: CalendarMark[]; defaults?: (day: DayKey) => string[] }): string[];
export interface PaginationProps { page: number; pageSize: number; total: number; onPage: (page: number) => void; noun?: string }
export interface GlassProps { as?: string; level?: 'bar' | 'panel' | 'raised'; className?: string; children?: ReactNode }
export interface IconProps { name: IconName; size?: number; tone?: 'line' | 'duotone'; label?: string; className?: string; style?: CSSProperties }
export interface IconTileProps { name: IconName; hue?: Hue; size?: number; halo?: boolean; className?: string }
export interface TitleBarProps { icon?: IconName; hue?: Hue; title: ReactNode; meta?: ReactNode; actions?: ReactNode; expanded?: boolean; onExpand?: () => void; onClose?: () => void; id?: string }
export interface WindowProps { icon?: IconName; hue?: Hue; title: ReactNode; meta?: ReactNode; actions?: ReactNode; active?: boolean; expanded?: boolean; onExpand?: () => void; onClose?: () => void; footer?: ReactNode; compactFooter?: boolean; flush?: boolean; children?: ReactNode; className?: string; style?: CSSProperties }
export interface DialogProps { open: boolean; onClose: () => void; title: ReactNode; icon?: IconName; hue?: Hue; footer?: ReactNode; width?: number; draggable?: boolean; closeLabel?: string; contained?: boolean; children?: ReactNode }
export interface RibbonCommand { label: string; icon: IconName; hue?: Hue; shortcut?: string; menu?: MenuItem[]; pressed?: boolean; disabled?: boolean; hideLabel?: boolean; onSelect?: () => void }
export type RibbonItem = RibbonCommand | { kind: 'stack'; items: RibbonCommand[] } | { kind: 'custom'; render: () => ReactNode };
export interface RibbonTab { id: string; label: string; hue?: Hue; contextual?: boolean; groups: { id?: string; label: string; items: RibbonItem[] }[] }
export interface RibbonProps { tabs: RibbonTab[]; start?: ReactNode; end?: ReactNode; defaultTab?: string; defaultCollapsed?: boolean; label?: string }
export interface TopBarProps { app: { name: string; icon: IconName; hue: Hue }; onLauncher: () => void; launcherOpen?: boolean; nav?: { id: string; label: string; icon?: IconName; dot?: Hue }[]; current?: string; onNavigate?: (id: string) => void; end?: ReactNode }
export interface LauncherApp { id?: string; name: string; icon: IconName; hue: Hue; badge?: string }
export interface LauncherProps { open: boolean; onClose: () => void; onOpenApp: (app: LauncherApp) => void; groups: { label: string; apps: LauncherApp[] }[]; title?: string; contained?: boolean }
export interface StatusBarProps { children?: ReactNode; end?: ReactNode }
export interface ContextMenuProps { items: MenuItem[] | (() => MenuItem[]); label?: string; children?: ReactNode; className?: string; style?: CSSProperties; defaultOpen?: { x: number; y: number; path?: number[] } }
export interface MenuProps { items: MenuItem[]; at: { x: number; y: number } | { rect: DOMRect; side?: 'right' | 'bottom' }; onClose: () => void; label?: string; trigger?: Element }
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; size?: 'sm' | 'md'; icon?: IconName; menu?: MenuItem[]; pressed?: boolean }
export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { icon: IconName; label: string; shortcut?: string; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; size?: 'sm' | 'md'; menu?: MenuItem[]; pressed?: boolean }
export interface SplitButtonProps { children: ReactNode; menu: MenuItem[]; menuLabel?: string; variant?: 'primary' | 'secondary' | 'danger'; icon?: IconName; onClick?: () => void }
export interface PillProps { hue?: Hue; icon?: IconName; dot?: boolean; solid?: boolean; children: ReactNode }
export interface TagProps { hue?: Hue; onRemove?: () => void; children: ReactNode }
export interface DotProps { hue?: Hue; hollow?: boolean; label?: string }
export interface AvatarProps { name: string; hue?: Hue; size?: number }
export interface KbdProps { children: ReactNode }
export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> { label: string; hideLabel?: boolean; icon?: IconName; hint?: string; error?: string; soft?: boolean; end?: ReactNode; inputRef?: React.Ref<HTMLInputElement> }
export interface SearchFieldProps extends InputHTMLAttributes<HTMLInputElement> { label?: string; shortcut?: string }
export interface SelectProps { label: string; options: { value: string; label: string; icon?: IconName; hue?: Hue }[]; value: string; onChange: (value: string) => void; icon?: IconName; style?: CSSProperties }
export interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> { label: string; hideLabel?: boolean; indeterminate?: boolean }
export interface SwitchProps extends InputHTMLAttributes<HTMLInputElement> { label: string }
export interface SegmentedProps { label: string; options: { value: string; label: string; icon?: IconName }[]; value: string; onChange: (value: string) => void }
export interface ProgressProps { value: number; max?: number; hue?: Hue; label: string }
export interface ObjectCardProps { icon: IconName; hue?: Hue; title: ReactNode; meta?: ReactNode; pills?: ReactNode; selected?: boolean; onClick?: () => void; children?: ReactNode }
export interface DataTableColumn<R> { key: string; label: string; width?: number; align?: 'end'; sortable?: boolean; render?: (row: R) => ReactNode }
export interface DataTableProps<R extends { id: string | number } = any> { label: string; columns: DataTableColumn<R>[]; rows: R[]; selected?: R['id'][]; onSelect?: (ids: R['id'][]) => void; sort?: { key: string; dir: 'asc' | 'desc' }; onSort?: (sort: { key: string; dir: 'asc' | 'desc' }) => void; menu?: (row: R) => MenuItem[]; resetKey?: string | number }
export interface ToastProps { title: ReactNode; icon?: IconName; hue?: Hue; children?: ReactNode; actions?: ReactNode; onClose?: () => void }
export interface TooltipProps { label: string; shortcut?: string; open?: boolean; children: ReactNode }


export declare function Icon(props: IconProps): React.ReactElement | null;
export declare function IconTile(props: IconTileProps): React.ReactElement;
export declare function Backdrop(props: BackdropProps): React.ReactElement;
export declare function Glass(props: GlassProps): React.ReactElement;
export declare function Dot(props: DotProps): React.ReactElement;
export declare function Pill(props: PillProps): React.ReactElement;
export declare function Tag(props: TagProps): React.ReactElement;
export declare function Kbd(props: KbdProps): React.ReactElement;
export declare function Avatar(props: AvatarProps): React.ReactElement;
export declare function Menu(props: MenuProps): React.ReactElement;
export declare function ContextMenu(props: ContextMenuProps): React.ReactElement;
export declare function Button(props: ButtonProps): React.ReactElement;
export declare function IconButton(props: IconButtonProps): React.ReactElement;
export declare function SplitButton(props: SplitButtonProps): React.ReactElement;
export declare function Tooltip(props: TooltipProps): React.ReactElement;
export declare function TextField(props: TextFieldProps): React.ReactElement;
export declare function TextArea(props: TextAreaProps): React.ReactElement;
export declare function SearchField(props: SearchFieldProps): React.ReactElement;
export declare function Select(props: SelectProps): React.ReactElement;
export declare function Checkbox(props: CheckboxProps): React.ReactElement;
export declare function Switch(props: SwitchProps): React.ReactElement;
export declare function Segmented(props: SegmentedProps): React.ReactElement;
export declare function Progress(props: ProgressProps): React.ReactElement;
export declare function TitleBar(props: TitleBarProps): React.ReactElement;
export declare function Window(props: WindowProps): React.ReactElement;
export declare function Dialog(props: DialogProps): React.ReactElement | null;
export declare function ObjectCard(props: ObjectCardProps): React.ReactElement;
export declare function Ribbon(props: RibbonProps): React.ReactElement;
export declare function AppFrame(props: AppFrameProps): React.ReactElement;
export declare function NavFrame(props: NavFrameProps): React.ReactElement;
export declare function Pagination(props: PaginationProps): React.ReactElement;
export declare function TopBar(props: TopBarProps): React.ReactElement;
export declare function StatusBar(props: StatusBarProps): React.ReactElement;
export declare function Launcher(props: LauncherProps): React.ReactElement | null;
export declare function TreeView(props: TreeViewProps): React.ReactElement;
export declare function MarkdownEditor(props: MarkdownEditorProps): React.ReactElement;
export declare function MarkdownView(props: MarkdownViewProps): React.ReactElement;
export declare function Calendar(props: CalendarProps): React.ReactElement;
export declare function DataTable<R extends { id: string | number } = any>(props: DataTableProps<R>): React.ReactElement;
export declare function Toast(props: ToastProps): React.ReactElement;
export declare const iconNames: string[];
