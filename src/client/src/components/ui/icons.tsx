import { motion, type Variants } from "motion/react";

import { LucideAnimated, type AnimatedIconProps } from "./lucide-animated-icon";
import {
  LucideAlignLeftIcon,
  LucideArrowDownIcon,
  LucideArrowLeftIcon,
  LucideArrowRightIcon,
  LucideArrowUpIcon,
  LucideBadgeAlertIcon,
  LucideBanIcon,
  LucideBlocksIcon,
  LucideBoxIcon,
  LucideCalendarDaysIcon,
  LucideChartColumnIncreasingIcon,
  LucideCheckIcon,
  LucideChevronDownIcon,
  LucideChevronLeftIcon,
  LucideChevronRightIcon,
  LucideChevronUpIcon,
  LucideChevronsUpDownIcon,
  LucideClockIcon,
  LucideCopyIcon,
  LucideCursorClickIcon,
  LucideDatabaseBackupIcon,
  LucideDeleteIcon,
  LucideDownloadIcon,
  LucideDropletIcon,
  LucideExpandIcon,
  LucideEyeIcon,
  LucideEyeOffIcon,
  LucideFileTextIcon,
  LucideFolderInputIcon,
  LucideFolderOpenIcon,
  LucideFolderPlusIcon,
  LucideFrameIcon,
  LucideGitCompareArrowsIcon,
  LucideGitGraphIcon,
  LucideGripVerticalIcon,
  LucideHammerIcon,
  LucideHistoryIcon,
  LucideKeyIcon,
  LucideLayoutGridIcon,
  LucideLayoutPanelTopIcon,
  LucideLinkIcon,
  LucideLockIcon,
  LucideLockOpenIcon,
  LucidePaletteIcon,
  LucidePanelLeftOpenIcon,
  LucidePlayIcon,
  LucidePlugZapIcon,
  LucidePlusIcon,
  LucideRedoIcon,
  LucideRefreshCwIcon,
  LucideRouteIcon,
  LucideSearchIcon,
  LucideShieldCheckIcon,
  LucideSquarePenIcon,
  LucideTerminalIcon,
  LucideTimerIcon,
  LucideUndoIcon,
  LucideUploadIcon,
  LucideUserIcon,
  LucideWorkflowIcon,
  LucideWrenchIcon,
  LucideXIcon,
  LucideZapIcon,
} from "./lucide-animated-registry";

export type ChevronDirection = "down" | "up" | "left" | "right";

export type ChevronIconProps = Omit<AnimatedIconProps, "direction"> & {
  direction?: ChevronDirection;
};

const POP_VARIANTS: Variants = {
  normal: { scale: 1 },
  animate: { scale: [1, 1.12, 1], transition: { duration: 0.35, ease: "easeInOut" } },
};

const SHAKE_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: { rotate: [0, -8, 8, -4, 0], transition: { duration: 0.45, ease: "easeInOut" } },
};

const NUDGE_RIGHT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, 2.5, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const POWER_STEM_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: { y: [0, -2, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const WAVE_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: { rotate: [0, -6, 5, 0], transition: { duration: 0.45, ease: "easeInOut" } },
};

const CODE_LEFT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, -1.8, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const CODE_RIGHT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, 1.8, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const DOT_VARIANTS: Variants = {
  normal: { scale: 1 },
  animate: (i: number) => ({
    scale: [1, 1.35, 1],
    transition: { duration: 0.35, delay: i * 0.08, ease: "easeInOut" },
  }),
};

/**
 * Conjunto de ícones do Prism migrado para a biblioteca `lucide-animated.com` (`motion/react`).
 * Cada componente anima ao passar o mouse sobre o controle pai e respeita `prefers-reduced-motion`.
 */
export function ChevronIcon({ direction = "down", ...props }: ChevronIconProps) {
  if (direction === "up") return <LucideChevronUpIcon {...props} />;
  if (direction === "left") return <LucideChevronLeftIcon {...props} />;
  if (direction === "right") return <LucideChevronRightIcon {...props} />;
  return <LucideChevronDownIcon {...props} />;
}

/** Seta para a esquerda (ex.: "Voltar ao diagrama"). */
export function ArrowLeftIcon(props: AnimatedIconProps) {
  return <LucideArrowLeftIcon {...props} />;
}

/** Seta para a direita. */
export function ArrowRightIcon(props: AnimatedIconProps) {
  return <LucideArrowRightIcon {...props} />;
}

/** RN-GRADE-021: a seta para cima, da ordem crescente no botão de ordenar do cabeçalho. */
export function ArrowUpIcon(props: AnimatedIconProps) {
  return <LucideArrowUpIcon {...props} />;
}

/** RN-GRADE-021: a seta para baixo, da ordem decrescente. */
export function ArrowDownIcon(props: AnimatedIconProps) {
  return <LucideArrowDownIcon {...props} />;
}

/** RN-GRADE-021: as duas setas, para cima e para baixo, da coluna sem ordem. */
export function ArrowsUpDownIcon(props: AnimatedIconProps) {
  return <LucideChevronsUpDownIcon {...props} />;
}

export function FolderIcon(props: AnimatedIconProps) {
  return <LucideFolderOpenIcon {...props} />;
}

export function FolderPlusIcon(props: AnimatedIconProps) {
  return <LucideFolderPlusIcon {...props} />;
}

export function FolderMoveIcon(props: AnimatedIconProps) {
  return <LucideFolderInputIcon {...props} />;
}

export function PencilIcon(props: AnimatedIconProps) {
  return <LucideSquarePenIcon {...props} />;
}

export function TrashIcon(props: AnimatedIconProps) {
  return <LucideDeleteIcon {...props} />;
}

export function PlusIcon(props: AnimatedIconProps) {
  return <LucidePlusIcon {...props} />;
}

/** O menos, par do `PlusIcon` (diminuir o zoom do programa, RN-ZOOM-001). */
export function MinusIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="minus" svgVariants={POP_VARIANTS} {...props}>
      <path d="M5 12h14" />
    </LucideAnimated>
  );
}

export function EyeIcon(props: AnimatedIconProps) {
  return <LucideEyeIcon {...props} />;
}

/** Conta-gotas / cor personalizada no seletor do ambiente (RN-CONN-017). */
export function EyedropperIcon(props: AnimatedIconProps) {
  return <LucideDropletIcon {...props} />;
}

export function EyeOffIcon(props: AnimatedIconProps) {
  return <LucideEyeOffIcon {...props} />;
}

export function LockIcon(props: AnimatedIconProps) {
  return <LucideLockIcon {...props} />;
}

export function LockOpenIcon(props: AnimatedIconProps) {
  return <LucideLockOpenIcon {...props} />;
}

/** Alfinete para fixar abas de resultado (no script ou no programa). */
export function PinIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className ? `size-4 flex-none ${className}` : "size-4 flex-none"}>
      <path d="M9.5 2.5 13.5 6.5 12 8l-2-1-2.5 2.5 1 2-1.2 1.2-2.8-2.8L2 14l4.1-2.5-2.8-2.8L4.5 7.5l2 1L9 6 8 4z" />
    </svg>
  );
}

export function PlugIcon(props: AnimatedIconProps) {
  return <LucidePlugZapIcon {...props} />;
}

export function CheckIcon(props: AnimatedIconProps) {
  return <LucideCheckIcon {...props} />;
}

export function DatabaseIcon(props: AnimatedIconProps) {
  return <LucideDatabaseBackupIcon {...props} />;
}

/** O diagrama de uma tabela: tabelas ligadas por relação. */
export function DiagramIcon(props: AnimatedIconProps) {
  return <LucideWorkflowIcon {...props} />;
}

/** A busca: a lupa. */
export function SearchIcon(props: AnimatedIconProps) {
  return <LucideSearchIcon {...props} />;
}

export function TableIcon(props: AnimatedIconProps) {
  return <LucideLayoutGridIcon {...props} />;
}

export function ColumnsIcon(props: AnimatedIconProps) {
  return <LucideLayoutPanelTopIcon {...props} />;
}

export function IndexIcon(props: AnimatedIconProps) {
  return <LucideAlignLeftIcon {...props} />;
}

export function ForeignKeyIcon(props: AnimatedIconProps) {
  return <LucideKeyIcon {...props} />;
}

/** A rotina (procedimento ou função). */
export function RoutineIcon(props: AnimatedIconProps) {
  return <LucideTerminalIcon {...props} />;
}

/** A sequência: o sustenido (#) de numeração sequencial. */
export function SequenceIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="hash" svgVariants={POP_VARIANTS} {...props}>
      <line x1="4" x2="20" y1="9" y2="9" />
      <line x1="4" x2="20" y1="15" y2="15" />
      <line x1="10" x2="8" y1="3" y2="21" />
      <line x1="16" x2="14" y1="3" y2="21" />
    </LucideAnimated>
  );
}

export function RefreshIcon(props: AnimatedIconProps) {
  return <LucideRefreshCwIcon {...props} />;
}

/** O relógio: a atualização automática do resultado (RN-GRADE-014). */
export function TimerIcon(props: AnimatedIconProps) {
  return <LucideTimerIcon {...props} />;
}

export function DownloadIcon(props: AnimatedIconProps) {
  return <LucideDownloadIcon {...props} />;
}

/** A seta para cima do "Importar conexões…". */
export function UploadIcon(props: AnimatedIconProps) {
  return <LucideUploadIcon {...props} />;
}

export function PowerIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="power" {...props}>
      {(controls) => (
        <>
          <motion.path d="M12 2v10" animate={controls} initial="normal" variants={POWER_STEM_VARIANTS} />
          <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
        </>
      )}
    </LucideAnimated>
  );
}

/** Uma consulta: a folha de papel da aba. */
export function DocumentIcon(props: AnimatedIconProps) {
  return <LucideFileTextIcon {...props} />;
}

/** Duas folhas, uma sobre a outra: "Duplicar conexão" (RN-CONN-016). */
export function DuplicateIcon(props: AnimatedIconProps) {
  return <LucideCopyIcon {...props} />;
}

export function CloseIcon(props: AnimatedIconProps) {
  return <LucideXIcon {...props} />;
}

/** Executar: o triângulo da biblioteca lucide-animated. */
export function PlayIcon(props: AnimatedIconProps) {
  return <LucidePlayIcon {...props} />;
}

/** Executar script (RN-SQL-019): os comandos em fila e o triângulo de executar. */
export function PlayScriptIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="play-script" {...props}>
      {(controls) => (
        <>
          <path d="M3 6h7" />
          <path d="M3 12h6" />
          <path d="M3 18h7" />
          <motion.polygon
            points="14 7 21 12 14 17 14 7"
            fill="currentColor"
            stroke="none"
            animate={controls}
            initial="normal"
            variants={NUDGE_RIGHT_VARIANTS}
          />
        </>
      )}
    </LucideAnimated>
  );
}

/** "Executar com valores…" (RN-VAR-026): o executar com chaves de variável. */
export function PlayValuesIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="play-values" {...props}>
      {(controls) => (
        <>
          <path d="M6 5a2 2 0 0 0-2 2v2a2 2 0 0 1-2 2 2 2 0 0 1 2 2v2a2 2 0 0 0 2 2" />
          <path d="m7.5 10 3 4" />
          <path d="m10.5 10-3 4" />
          <motion.polygon
            points="14 7 21 12 14 17 14 7"
            fill="currentColor"
            stroke="none"
            animate={controls}
            initial="normal"
            variants={NUDGE_RIGHT_VARIANTS}
          />
        </>
      )}
    </LucideAnimated>
  );
}

/** Cancelar o comando em execução. */
export function StopIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="stop" svgVariants={POP_VARIANTS} {...props}>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
    </LucideAnimated>
  );
}

/** A área de trabalho: o navegador à esquerda e as abas à direita. */
export function WorkbenchIcon(props: AnimatedIconProps) {
  return <LucidePanelLeftOpenIcon {...props} />;
}

/** Os drivers: o pacote que se baixa. */
export function PackageIcon(props: AnimatedIconProps) {
  return <LucideBoxIcon {...props} />;
}

/** "Sem cor" nas bolinhas de cor da pasta e do script (RN-PASTA-007 e RN-SCRIPT-006). */
export function NoColorIcon(props: AnimatedIconProps) {
  return <LucideBanIcon {...props} />;
}

/** Código: os sinais de menor e de maior, e a barra entre eles. */
export function CodeIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="code" {...props}>
      {(controls) => (
        <>
          <motion.path d="m18 16 4-4-4-4" animate={controls} initial="normal" variants={CODE_RIGHT_VARIANTS} />
          <motion.path d="m6 8-4 4 4 4" animate={controls} initial="normal" variants={CODE_LEFT_VARIANTS} />
          <path d="m14.5 4-5 16" />
        </>
      )}
    </LucideAnimated>
  );
}

/** Gráfico: três barras sobre a base. */
export function ChartIcon(props: AnimatedIconProps) {
  return <LucideChartColumnIncreasingIcon {...props} />;
}

/** Relógio: o mostrador e os dois ponteiros. */
export function ClockIcon(props: AnimatedIconProps) {
  return <LucideClockIcon {...props} />;
}

/** Raio. */
export function LightningIcon(props: AnimatedIconProps) {
  return <LucideZapIcon {...props} />;
}

/** Inseto: o corpo, as antenas e as seis patas. */
export function BugIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="bug" svgVariants={SHAKE_VARIANTS} {...props}>
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </LucideAnimated>
  );
}

/** Chave inglesa. */
export function WrenchIcon(props: AnimatedIconProps) {
  return <LucideWrenchIcon {...props} />;
}

/** Estrela de cinco pontas. */
export function StarIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="star" svgVariants={POP_VARIANTS} {...props}>
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </LucideAnimated>
  );
}

/** RN-VERIF-003: a conexão que não respondeu à verificação (o triângulo de atenção, com a exclamação). */
export function AlertIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="alert" svgVariants={SHAKE_VARIANTS} {...props}>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </LucideAnimated>
  );
}

export function FlagIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="flag" svgVariants={WAVE_VARIANTS} {...props}>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" x2="4" y1="22" y2="15" />
    </LucideAnimated>
  );
}

/** RN-CONSTRUIR-001: martelo do modo Construir. */
export function BuildIcon(props: AnimatedIconProps) {
  return <LucideHammerIcon {...props} />;
}

/** Conta: a cabeça e os ombros de uma pessoa. */
export function UserIcon(props: AnimatedIconProps) {
  return <LucideUserIcon {...props} />;
}

/** Aparência: a paleta de pintor. */
export function PaletteIcon(props: AnimatedIconProps) {
  return <LucidePaletteIcon {...props} />;
}

/** Sobre: o "i" de informação, num círculo. */
export function InfoIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="info" svgVariants={POP_VARIANTS} {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </LucideAnimated>
  );
}

/** Plugins: blocos modulares. */
export function PuzzleIcon(props: AnimatedIconProps) {
  return <LucideBlocksIcon {...props} />;
}

/** Transações: as duas setas opostas, da ida e da volta. */
export function TransactionIcon(props: AnimatedIconProps) {
  return <LucideGitCompareArrowsIcon {...props} />;
}

/** Histórico: o relógio com a seta de retorno anti-horária (RN-HIST-001). */
export function HistoryIcon(props: AnimatedIconProps) {
  return <LucideHistoryIcon {...props} />;
}

/** Auditoria: o escudo com a marca de conferido (RN-AUDIT-010). */
export function ShieldCheckIcon(props: AnimatedIconProps) {
  return <LucideShieldCheckIcon {...props} />;
}

/** RN-AUDIT-005: nível Atenção — a exclamação no selo de alerta. */
export function AlertCircleIcon(props: AnimatedIconProps) {
  return <LucideBadgeAlertIcon {...props} />;
}

/** RN-AUDIT-005: nível Crítico — a exclamação dentro de um octógono de parada. */
export function OctagonAlertIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="octagon-alert" svgVariants={SHAKE_VARIANTS} {...props}>
      <path d="M12 16h.01" />
      <path d="M12 8v4" />
      <path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" />
    </LucideAnimated>
  );
}

/** Calendário: seletor de data e hora (`DatePicker` / `DateTimePicker`). */
export function CalendarIcon(props: AnimatedIconProps) {
  return <LucideCalendarDaysIcon {...props} />;
}

/** Desfazer: seta curva para a esquerda. */
export function UndoIcon(props: AnimatedIconProps) {
  return <LucideUndoIcon {...props} />;
}

/** Refazer: seta curva para a direita. */
export function RedoIcon(props: AnimatedIconProps) {
  return <LucideRedoIcon {...props} />;
}

/** Mais ações: três pontos alinhados na horizontal. */
export function MoreIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="ellipsis" {...props}>
      {(controls) => (
        <>
          <motion.circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" custom={0} animate={controls} initial="normal" variants={DOT_VARIANTS} />
          <motion.circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" custom={1} animate={controls} initial="normal" variants={DOT_VARIANTS} />
          <motion.circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" custom={2} animate={controls} initial="normal" variants={DOT_VARIANTS} />
        </>
      )}
    </LucideAnimated>
  );
}

/** Alça de arrasto: seis pontos em duas colunas. */
export function GripIcon(props: AnimatedIconProps) {
  return <LucideGripVerticalIcon width={14} height={16} {...props} />;
}

/** Mover pelo diagrama: cruz com setas nas quatro pontas. */
export function MoveIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="move" svgVariants={POP_VARIANTS} {...props}>
      <path d="M12 2v20" />
      <path d="m15 19-3 3-3-3" />
      <path d="m19 9 3 3-3 3" />
      <path d="M2 12h20" />
      <path d="m5 9-3 3 3 3" />
      <path d="m9 5 3-3 3 3" />
    </LucideAnimated>
  );
}

/** Cursor de seleção no diagrama. */
export function CursorIcon(props: AnimatedIconProps) {
  return <LucideCursorClickIcon {...props} />;
}

/** Ajustar à tela: quatro cantos de enquadramento. */
export function FitIcon(props: AnimatedIconProps) {
  return <LucideExpandIcon {...props} />;
}

/** Mini-mapa: quadro de visualização. */
export function MinimapIcon(props: AnimatedIconProps) {
  return <LucideFrameIcon {...props} />;
}

/** Chave primária (PK) nas linhas de coluna do diagrama. */
export function KeyIcon(props: AnimatedIconProps) {
  return <LucideKeyIcon {...props} />;
}

/** Referência de chave estrangeira (FK) nas linhas de coluna do diagrama. */
export function LinkIcon(props: AnimatedIconProps) {
  return <LucideLinkIcon {...props} />;
}

/** Ligar colunas no modo Construir: rota entre dois nós. */
export function ConnectColumnsIcon(props: AnimatedIconProps) {
  return <LucideRouteIcon {...props} />;
}

/** Organizar automaticamente os cartões do diagrama. */
export function AutoLayoutIcon(props: AnimatedIconProps) {
  return <LucideGitGraphIcon {...props} />;
}
