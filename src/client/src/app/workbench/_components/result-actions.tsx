import { Expand, Shrink } from "lucide-react";

import { ChevronIcon } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { iconControlSize } from "../_lib/result-bar";
import { controlsOf, type PaneMode } from "../_lib/result-layout";
import { resultPlaceCopy } from "../_lib/result-place.copy";
import { closeShortcutLabel } from "../_lib/tab-strip";

/** Maximizar: `Expand` de `lucide-react`. */
function MaximizeIcon() {
  return <Expand width={16} height={16} strokeWidth={2} aria-hidden="true" data-icon="expand" className="flex-none" />;
}

/** Restaurar o tamanho: `Shrink` de `lucide-react`. */
function RestoreIcon() {
  return <Shrink width={16} height={16} strokeWidth={2} aria-hidden="true" data-icon="shrink" className="flex-none" />;
}

/** RN-ABAS-009: os dois só existem na barra da área de resultado da aba de consulta, com 24 px. */
const buttonClass = cn("flex cursor-pointer items-center justify-center rounded-sm text-muted transition-colors hover:bg-selected hover:text-ink", iconControlSize.bar);

type ResultActionsProps = {
  mode: PaneMode;
  onAction: (action: "collapse" | "maximize" | "restore") => void;
};

/**
 * Os botões do fim da barra do resultado (RN-PAINEL-001): recolher ou restaurar a área, e maximizá-la
 * ou restaurá-la. Cada um é sempre o mesmo botão, só troca o que faz (`controlsOf`): o foco fica nele
 * depois do clique, e o rótulo acessível e a dica dizem a ação que vem.
 */
export function ResultActions({ mode, onAction }: ResultActionsProps) {
  const controls = controlsOf(mode);

  return (
    <div className="flex items-center gap-0.5 pl-1">
      <button type="button" aria-label={controls.collapse.label} title={controls.collapse.label} onClick={() => onAction(controls.collapse.action)} className={buttonClass}>
        {/* Recolhida, a seta aponta para onde a área vai abrir. */}
        <ChevronIcon className={cn("transition-transform", mode === "collapsed" && "rotate-180")} />
      </button>
      <button type="button" aria-label={controls.maximize.label} title={controls.maximize.label} onClick={() => onAction(controls.maximize.action)} className={buttonClass}>
        {mode === "maximized" ? <RestoreIcon /> : <MaximizeIcon />}
      </button>
    </div>
  );
}

/**
 * "Voltar para o painel" (RN-ABAS-013), na ponta direita da barra da área de resultado na janela do resultado, com texto: volta o resultado ao painel da aba,
 * fecha a janela e traz à frente a janela da aba. O Ctrl+W (Cmd+W no macOS) com o foco na janela faz o mesmo, e a dica o diz.
 */
export function BackToPanelButton({ onClick }: { onClick: () => void }) {
  const platform = typeof navigator === "undefined" ? "" : navigator.platform;

  return (
    <div className="flex items-center pl-1">
      <button type="button" title={resultPlaceCopy.window.backHint(closeShortcutLabel(platform))} onClick={onClick} className="h-6 cursor-pointer rounded-sm px-2 text-xs font-medium whitespace-nowrap text-muted transition-colors hover:bg-selected hover:text-ink">
        {resultPlaceCopy.window.back}
      </button>
    </div>
  );
}
