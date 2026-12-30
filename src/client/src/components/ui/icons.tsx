import type { ComponentProps, ReactNode } from "react";
import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  BadgeAlert,
  Ban,
  Blocks,
  Box,
  Bug,
  CalendarDays,
  ChartColumnIncreasing,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Clock,
  CodeXml,
  Copy,
  DatabaseBackup,
  Download,
  Droplet,
  Ellipsis,
  Expand,
  Eye,
  EyeOff,
  FileText,
  Flag,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Frame,
  GitCompareArrows,
  GitGraph,
  GripVertical,
  Hammer,
  Hash,
  History,
  IdCard,
  Info,
  Key,
  LayoutGrid,
  LayoutPanelTop,
  Link,
  Lock,
  LockOpen,
  Minus,
  MousePointerClick,
  Move,
  OctagonAlert,
  Palette,
  PanelLeftOpen,
  Pin,
  Play,
  PlugZap,
  Plus,
  Power,
  Redo,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Sigma,
  SquarePen,
  Star,
  Terminal,
  Timer,
  Trash2,
  TriangleAlert,
  type LucideIcon,
  Undo,
  Upload,
  User,
  Workflow,
  Wrench,
  X,
  Zap,
} from "lucide-react";

import { cn } from "@/lib/utils/cn";

export type IconProps = ComponentProps<"svg">;

export type ChevronDirection = "down" | "up" | "left" | "right";

export type ChevronIconProps = Omit<IconProps, "direction"> & {
  direction?: ChevronDirection;
};

/**
 * Renderiza um ícone estático de `lucide-react` no tamanho padrão 16×16 do Prism, mantendo
 * `aria-hidden="true"` e `data-icon` para acessibilidade e testes.
 */
function renderLucide(
  Icon: LucideIcon,
  iconName: string,
  { className, width = 16, height = 16, strokeWidth = 2, ...props }: IconProps,
) {
  return (
    <Icon
      width={width}
      height={height}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      data-icon={iconName}
      className={cn("flex-none", className)}
      {...props}
    />
  );
}

/** Ícone SVG estático para desenhos próprios do Prism que não existem no catálogo do Lucide. */
function StaticIcon({
  iconName,
  className,
  width = 16,
  height = 16,
  strokeWidth = 2,
  children,
  ...props
}: IconProps & { iconName: string; children: ReactNode }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={iconName}
      className={cn("flex-none", className)}
      {...props}
    >
      {children}
    </svg>
  );
}

/** Conjunto de ícones do Prism usando os componentes estáticos do `lucide-react`. */
export function ChevronIcon({ direction = "down", ...props }: ChevronIconProps) {
  if (direction === "up") return renderLucide(ChevronUp, "chevron-up", props);
  if (direction === "left") return renderLucide(ChevronLeft, "chevron-left", props);
  if (direction === "right") return renderLucide(ChevronRight, "chevron-right", props);
  return renderLucide(ChevronDown, "chevron-down", props);
}

/** Seta para a esquerda (ex.: "Voltar ao diagrama"). */
export function ArrowLeftIcon(props: IconProps) {
  return renderLucide(ArrowLeft, "arrow-left", props);
}

/** Seta para a direita. */
export function ArrowRightIcon(props: IconProps) {
  return renderLucide(ArrowRight, "arrow-right", props);
}

/** RN-GRADE-021: a seta para cima, da ordem crescente no botão de ordenar do cabeçalho. */
export function ArrowUpIcon(props: IconProps) {
  return renderLucide(ArrowUp, "arrow-up", props);
}

/** RN-GRADE-021: a seta para baixo, da ordem decrescente. */
export function ArrowDownIcon(props: IconProps) {
  return renderLucide(ArrowDown, "arrow-down", props);
}

/** RN-GRADE-021: as duas setas, para cima e para baixo, da coluna sem ordem. */
export function ArrowsUpDownIcon(props: IconProps) {
  return renderLucide(ChevronsUpDown, "chevrons-up-down", props);
}

export function FolderIcon(props: IconProps) {
  return renderLucide(FolderOpen, "folder-open", props);
}

export function FolderPlusIcon(props: IconProps) {
  return renderLucide(FolderPlus, "folder-plus", props);
}

export function FolderMoveIcon(props: IconProps) {
  return renderLucide(FolderInput, "folder-input", props);
}

export function PencilIcon(props: IconProps) {
  return renderLucide(SquarePen, "square-pen", props);
}

export function TrashIcon(props: IconProps) {
  return renderLucide(Trash2, "delete", props);
}

export function PlusIcon(props: IconProps) {
  return renderLucide(Plus, "plus", props);
}

/** O menos, par do `PlusIcon` (diminuir o zoom do programa, RN-ZOOM-001). */
export function MinusIcon(props: IconProps) {
  return renderLucide(Minus, "minus", props);
}

export function EyeIcon(props: IconProps) {
  return renderLucide(Eye, "eye", props);
}

/** Conta-gotas / cor personalizada no seletor do ambiente (RN-CONN-017). */
export function EyedropperIcon(props: IconProps) {
  return renderLucide(Droplet, "droplet", props);
}

export function EyeOffIcon(props: IconProps) {
  return renderLucide(EyeOff, "eye-off", props);
}

export function LockIcon(props: IconProps) {
  return renderLucide(Lock, "lock", props);
}

export function LockOpenIcon(props: IconProps) {
  return renderLucide(LockOpen, "lock-open", props);
}

/** Alfinete para fixar abas de resultado (no script ou no programa). */
export function PinIcon(props: IconProps) {
  return renderLucide(Pin, "pin", props);
}

export function PlugIcon(props: IconProps) {
  return renderLucide(PlugZap, "plug-zap", props);
}

export function CheckIcon(props: IconProps) {
  return renderLucide(Check, "check", props);
}

export function DatabaseIcon(props: IconProps) {
  return renderLucide(DatabaseBackup, "database-backup", props);
}

/** O replicate do Informix: a tabela que vai e vem entre dois servidores (RN-REPL-005). */
export function ReplicateIcon(props: IconProps) {
  return renderLucide(ArrowLeftRight, "arrow-left-right", props);
}

/** O diagrama de uma tabela: tabelas ligadas por relação. */
export function DiagramIcon(props: IconProps) {
  return renderLucide(Workflow, "workflow", props);
}

/** A busca: a lupa. */
export function SearchIcon(props: IconProps) {
  return renderLucide(Search, "search", props);
}

export function TableIcon(props: IconProps) {
  return renderLucide(LayoutGrid, "layout-grid", props);
}

export function ColumnsIcon(props: IconProps) {
  return renderLucide(LayoutPanelTop, "layout-panel-top", props);
}

export function IndexIcon(props: IconProps) {
  return renderLucide(AlignLeft, "align-left", props);
}

export function ForeignKeyIcon(props: IconProps) {
  return renderLucide(Key, "key", props);
}

/** A rotina (procedimento ou função). */
export function RoutineIcon(props: IconProps) {
  return renderLucide(Terminal, "terminal", props);
}

/** A sequência: o sustenido (#) de numeração sequencial. */
export function SequenceIcon(props: IconProps) {
  return renderLucide(Hash, "hash", props);
}

export function RefreshIcon(props: IconProps) {
  return renderLucide(RefreshCw, "refresh-cw", props);
}

/** O relógio: a atualização automática do resultado (RN-GRADE-014). */
export function TimerIcon(props: IconProps) {
  return renderLucide(Timer, "timer", props);
}

/** A visão de registro (RN-GRADE-031): uma linha do resultado na vertical. */
export function RecordIcon(props: IconProps) {
  return renderLucide(IdCard, "id-card", props);
}

/** O painel de cálculo (RN-GRADE-032): o somatório. */
export function SumIcon(props: IconProps) {
  return renderLucide(Sigma, "sigma", props);
}

export function DownloadIcon(props: IconProps) {
  return renderLucide(Download, "download", props);
}

/** A seta para cima do "Importar conexões…". */
export function UploadIcon(props: IconProps) {
  return renderLucide(Upload, "upload", props);
}

export function PowerIcon(props: IconProps) {
  return renderLucide(Power, "power", props);
}

/** Uma consulta: a folha de papel da aba. */
export function DocumentIcon(props: IconProps) {
  return renderLucide(FileText, "file-text", props);
}

/** Duas folhas, uma sobre a outra: "Duplicar conexão" (RN-CONN-016). */
export function DuplicateIcon(props: IconProps) {
  return renderLucide(Copy, "copy", props);
}

export function CloseIcon(props: IconProps) {
  return renderLucide(X, "x", props);
}

/** Executar: o triângulo do Lucide. */
export function PlayIcon(props: IconProps) {
  return renderLucide(Play, "play", props);
}

/** Executar script (RN-SQL-019): os comandos em fila e o triângulo de executar. */
export function PlayScriptIcon(props: IconProps) {
  return (
    <StaticIcon iconName="play-script" {...props}>
      <path d="M3 6h7" />
      <path d="M3 12h6" />
      <path d="M3 18h7" />
      <polygon points="14 7 21 12 14 17 14 7" fill="currentColor" stroke="none" />
    </StaticIcon>
  );
}

/** "Executar com valores…" (RN-VAR-026): o executar com chaves de variável. */
export function PlayValuesIcon(props: IconProps) {
  return (
    <StaticIcon iconName="play-values" {...props}>
      <path d="M6 5a2 2 0 0 0-2 2v2a2 2 0 0 1-2 2 2 2 0 0 1 2 2v2a2 2 0 0 0 2 2" />
      <path d="m7.5 10 3 4" />
      <path d="m10.5 10-3 4" />
      <polygon points="14 7 21 12 14 17 14 7" fill="currentColor" stroke="none" />
    </StaticIcon>
  );
}

/** Cancelar o comando em execução. */
export function StopIcon(props: IconProps) {
  return (
    <StaticIcon iconName="stop" {...props}>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
    </StaticIcon>
  );
}

/** A área de trabalho: o navegador à esquerda e as abas à direita. */
export function WorkbenchIcon(props: IconProps) {
  return renderLucide(PanelLeftOpen, "panel-left-open", props);
}

/** Os drivers: o pacote que se baixa. */
export function PackageIcon(props: IconProps) {
  return renderLucide(Box, "box", props);
}

/** "Sem cor" nas bolinhas de cor da pasta e do script (RN-PASTA-007 e RN-SCRIPT-006). */
export function NoColorIcon(props: IconProps) {
  return renderLucide(Ban, "ban", props);
}

/** Código: os sinais de menor e de maior, e a barra entre eles. */
export function CodeIcon(props: IconProps) {
  return renderLucide(CodeXml, "code", props);
}

/** Gráfico: três barras sobre a base. */
export function ChartIcon(props: IconProps) {
  return renderLucide(ChartColumnIncreasing, "chart-column-increasing", props);
}

/** Relógio: o mostrador e os dois ponteiros. */
export function ClockIcon(props: IconProps) {
  return renderLucide(Clock, "clock", props);
}

/** Raio. */
export function LightningIcon(props: IconProps) {
  return renderLucide(Zap, "zap", props);
}

/** Inseto: o corpo, as antenas e as seis patas. */
export function BugIcon(props: IconProps) {
  return renderLucide(Bug, "bug", props);
}

/** Chave inglesa. */
export function WrenchIcon(props: IconProps) {
  return renderLucide(Wrench, "wrench", props);
}

/** Estrela de cinco pontas. */
export function StarIcon(props: IconProps) {
  return renderLucide(Star, "star", props);
}

/** RN-VERIF-003: a conexão que não respondeu à verificação (o triângulo de atenção, com a exclamação). */
export function AlertIcon(props: IconProps) {
  return renderLucide(TriangleAlert, "alert", props);
}

export function FlagIcon(props: IconProps) {
  return renderLucide(Flag, "flag", props);
}

/** RN-CONSTRUIR-001: martelo do modo Construir. */
export function BuildIcon(props: IconProps) {
  return renderLucide(Hammer, "hammer", props);
}

/** Conta: a cabeça e os ombros de uma pessoa. */
export function UserIcon(props: IconProps) {
  return renderLucide(User, "user", props);
}

/** Aparência: a paleta de pintor. */
export function PaletteIcon(props: IconProps) {
  return renderLucide(Palette, "palette", props);
}

/** Sobre: o "i" de informação, num círculo. */
export function InfoIcon(props: IconProps) {
  return renderLucide(Info, "info", props);
}

/** Plugins: blocos modulares. */
export function PuzzleIcon(props: IconProps) {
  return renderLucide(Blocks, "blocks", props);
}

/** Transações: as duas setas opostas, da ida e da volta. */
export function TransactionIcon(props: IconProps) {
  return renderLucide(GitCompareArrows, "git-compare-arrows", props);
}

/** Histórico: o relógio com a seta de retorno anti-horária (RN-HIST-001). */
export function HistoryIcon(props: IconProps) {
  return renderLucide(History, "history", props);
}

/** Auditoria: o escudo com a marca de conferido (RN-AUDIT-010). */
export function ShieldCheckIcon(props: IconProps) {
  return renderLucide(ShieldCheck, "shield-check", props);
}

/** RN-AUDIT-005: nível Atenção — a exclamação no selo de alerta. */
export function AlertCircleIcon(props: IconProps) {
  return renderLucide(BadgeAlert, "badge-alert", props);
}

/** RN-AUDIT-005: nível Crítico — a exclamação dentro de um octógono de parada. */
export function OctagonAlertIcon(props: IconProps) {
  return renderLucide(OctagonAlert, "octagon-alert", props);
}

/** Calendário: seletor de data e hora (`DatePicker` / `DateTimePicker`). */
export function CalendarIcon(props: IconProps) {
  return renderLucide(CalendarDays, "calendar-days", props);
}

/** Desfazer: seta curva para a esquerda. */
export function UndoIcon(props: IconProps) {
  return renderLucide(Undo, "undo", props);
}

/** Refazer: seta curva para a direita. */
export function RedoIcon(props: IconProps) {
  return renderLucide(Redo, "redo", props);
}

/** Mais ações: três pontos alinhados na horizontal. */
export function MoreIcon(props: IconProps) {
  return renderLucide(Ellipsis, "ellipsis", props);
}

/** Alça de arrasto: seis pontos em duas colunas. */
export function GripIcon(props: IconProps) {
  return renderLucide(GripVertical, "grip-vertical", { width: 14, height: 16, ...props });
}

/** Mover pelo diagrama: cruz com setas nas quatro pontas. */
export function MoveIcon(props: IconProps) {
  return renderLucide(Move, "move", props);
}

/** Cursor de seleção no diagrama. */
export function CursorIcon(props: IconProps) {
  return renderLucide(MousePointerClick, "cursor-click", props);
}

/** Ajustar à tela: quatro cantos de enquadramento. */
export function FitIcon(props: IconProps) {
  return renderLucide(Expand, "expand", props);
}

/** Mini-mapa: quadro de visualização. */
export function MinimapIcon(props: IconProps) {
  return renderLucide(Frame, "frame", props);
}

/** Chave primária (PK) nas linhas de coluna do diagrama. */
export function KeyIcon(props: IconProps) {
  return renderLucide(Key, "key", props);
}

/** Referência de chave estrangeira (FK) nas linhas de coluna do diagrama. */
export function LinkIcon(props: IconProps) {
  return renderLucide(Link, "link", props);
}

/** Ligar colunas no modo Construir: rota entre dois nós. */
export function ConnectColumnsIcon(props: IconProps) {
  return renderLucide(Route, "route", props);
}

/** Organizar automaticamente os cartões do diagrama. */
export function AutoLayoutIcon(props: IconProps) {
  return renderLucide(GitGraph, "git-graph", props);
}
