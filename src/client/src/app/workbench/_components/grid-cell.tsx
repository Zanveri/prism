import type { CSSProperties, ReactNode } from "react";

import { cellColorStyle, resolveCellColor, type DataColorsPreferences } from "@/app/settings/_lib/data-colors";
import { formatCellValue, isCheckboxBooleanColumn, type DataFormatPreferences } from "@/app/settings/_lib/data-format";
import type { ThemeId } from "@/app/settings/_lib/theme";
import { cn } from "@/lib/utils/cn";

import type { ColumnLink } from "../_lib/foreign-key-links";
import type { RowMark } from "../_lib/grid-editing";
import { multiEditCopy } from "../_lib/multi-edit.copy";
import type { QueryColumn } from "../_lib/query.schema";
import type { EditValue } from "../_lib/record-edits";
import { recordsCopy } from "../_lib/records.copy";
import { workbenchCopy } from "../_lib/workbench.copy";

const copy = workbenchCopy.result;
const editCopy = recordsCopy.edit;

/** O fundo das células achadas pelo "Localizar" (RN-GRADE-028), o mesmo tom da busca do editor de SQL. */
export const foundCellClass = "bg-[color-mix(in_srgb,var(--color-accent)_32%,transparent)]";

export type GridCellInput = {
  column: QueryColumn;
  /** A posição da coluna no resultado: as marcas, os links e as pendências são por ela. */
  dataIndex: number;
  value: string | null;
  /** O valor chegou cortado (RN-SQL-011). */
  truncated: boolean;
  /** RN-EDIT-009: o banco preencheu a célula num "Salvar", e a tela não sabe o valor. */
  generated: boolean;
  nullText: string;
  link: ColumnLink | undefined;
  onFollow: ((columnIndex: number, value: string) => void) | undefined;
  linkable: (value: string) => boolean;
  mark: RowMark | undefined;
  /** RN-EDIT-018: a alteração da coluna inteira pendente nesta coluna. */
  whole: { value: EditValue; hint: string; uncertain: boolean } | undefined;
  /** As classes da linha marcada para exclusão (`rowMarkClasses`), para o link ficar riscado como o resto. */
  markCell: string | false | undefined;
  /** A célula está escolhida: a cor de fundo da pessoa não cobre a da escolha. */
  chosen: boolean;
  dataColors: DataColorsPreferences;
  dataFormat: DataFormatPreferences;
  themeId: ThemeId;
  /** A classe do texto riscado ao lado do valor novo: na grade, o tamanho dele segue o zoom. */
  struckClass?: string;
};

export type GridCellLook = {
  children: ReactNode;
  className: string;
  /** A dica que a célula tem por si (o valor lido, o cortado, o gerado pelo banco); sem ela, `fullText` é a do valor que não coube. */
  title: string | undefined;
  /** O valor inteiro como a célula o mostra, quando nada foi cortado nem trocado: quem desenha o põe na dica se ele não couber. */
  fullText: string | null;
  /** A célula tem uma pendência, dela ou da coluna inteira: o fundo é o da alteração. */
  pending: boolean;
  color: CSSProperties | undefined;
};

const struckDefault = "mr-2 text-[length:calc(11px*var(--grid-zoom))] text-muted line-through";

/**
 * O que uma célula mostra (RN-SQL-011, RN-EDIT-004, 009 e 018, RN-TABELA-007): o valor formatado, o nulo, o cortado, o alterado com o lido riscado ao lado, o
 * gerado pelo banco e o link de chave estrangeira. É o mesmo na grade (`result-grid.tsx`) e na visão de registro (`record-view.tsx`): cada uma só põe a caixa.
 * O valor entra como texto dos filhos do React, nunca como HTML (RN-SHELL-002).
 */
export function gridCellLook({ column, dataIndex, value, truncated, generated, nullText, link, onFollow, linkable, mark, whole: wholeColumn, markCell, chosen, dataColors, dataFormat, themeId, struckClass = struckDefault }: GridCellInput): GridCellLook {
  const deleted = mark?.deleted === true;
  const checkboxBool = isCheckboxBooleanColumn(column, dataFormat);
  const formatVal = (raw: string | null) => (raw === null ? nullText : formatCellValue(raw, column, dataFormat));
  const align = column.kind === "number" ? "text-right" : checkboxBool ? "text-center font-mono" : "";
  const colorFor = (raw: string | null, display: string, suppressBackground: boolean) =>
    cellColorStyle(resolveCellColor(dataColors, themeId, column, raw, display), { suppressBackground: suppressBackground || chosen, suppressText: deleted });

  // RN-EDIT-018: a coluna inteira pendente vale na linha lida que não está marcada para exclusão; a referência da célula passa a ser o valor dela.
  const whole = mark?.kind === "new" || deleted ? undefined : wholeColumn;

  // RN-EDIT-004: a célula alterada mostra o valor lido riscado ao lado do novo, como no canvas; na linha nova, só o que foi preenchido. Sob a coluna inteira,
  // o riscado é o valor dela (RN-EDIT-018).
  if (mark?.pending.has(dataIndex) === true) {
    const next = mark.pending.get(dataIndex) ?? null;
    const struck = whole === undefined ? value : whole.value;
    const nextDisplay = formatVal(next);
    return {
      title: mark.kind !== "read" ? undefined : whole === undefined ? editCopy.pendingTitle(value ?? nullText) : multiEditCopy.ownTitle(whole.value ?? nullText),
      className: cn(align, "bg-accent/20"),
      fullText: null,
      pending: true,
      color: colorFor(next, nextDisplay, true),
      children: (
        <>
          {mark.kind === "read" ? <span className={struckClass}>{formatVal(struck)}</span> : null}
          {next === null ? <span className="text-subtle">{nullText}</span> : nextDisplay}
        </>
      ),
    };
  }

  if (whole !== undefined) {
    const wholeDisplay = formatVal(whole.value);
    return {
      title: whole.uncertain ? `${multiEditCopy.wholeTitle(value ?? nullText)}\n${multiEditCopy.uncertain}` : multiEditCopy.wholeTitle(value ?? nullText),
      className: cn(align, "bg-accent/20"),
      fullText: null,
      pending: true,
      color: colorFor(whole.value, wholeDisplay, true),
      children: (
        <>
          <span className={struckClass}>{formatVal(value)}</span>
          {whole.value === null ? <span className="text-subtle">{nullText}</span> : wholeDisplay}
        </>
      ),
    };
  }

  // A coluna da linha nova que ninguém preencheu fica vazia: o banco põe o padrão da tabela.
  if (mark?.kind === "new") return { title: undefined, className: "", fullText: null, pending: false, color: undefined, children: null };

  // RN-EDIT-009: o banco preencheu a coluna da linha nova salva, e o valor só vem executando de novo.
  if (generated) return { title: editCopy.generated, className: "text-subtle italic", fullText: null, pending: false, color: undefined, children: editCopy.generated };

  if (value === null) return { title: undefined, className: cn(align, "text-subtle"), fullText: null, pending: false, color: colorFor(null, nullText, false), children: nullText };

  const display = formatCellValue(value, column, dataFormat);
  const color = colorFor(value, display, false);

  if (truncated) {
    return {
      title: copy.truncated,
      className: "flex",
      fullText: null,
      pending: false,
      color,
      children: (
        <>
          {/* Sem as reticências do corte visual: a marca do valor cortado é a do fim, em cor de atenção. */}
          <span className={cn("min-w-0 flex-1 overflow-hidden", align)}>{display}</span>
          <span className="flex-none font-semibold text-accent">…</span>
        </>
      ),
    };
  }

  // O valor de uma chave estrangeira é um link para a tabela referenciada, filtrada por ele (RN-TABELA-007); o cortado e o que não cabe no filtro, não.
  if (link !== undefined && onFollow !== undefined && linkable(value)) {
    return {
      title: undefined,
      className: align,
      fullText: null,
      pending: false,
      color,
      children: (
        <button
          type="button"
          onClick={() => onFollow(dataIndex, value)}
          title={copy.followTitle(link.table.name, link.column)}
          aria-label={copy.followLabel(link.table.name, link.column, value)}
          className={cn("max-w-full cursor-pointer truncate text-left text-postgres underline underline-offset-[3px] hover:brightness-125", markCell)}
        >
          {display}
        </button>
      ),
    };
  }

  return { title: undefined, className: align, fullText: display, pending: false, color, children: display };
}
