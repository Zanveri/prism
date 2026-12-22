import type { VirtualKeyCopy } from "./virtual-key.copy";

export const virtualKeyCopyEs: VirtualKeyCopy = {
  title: "Clave única virtual",
  description: (table: string) => `La tabla “${table}” no tiene clave primaria ni índice único sin nulos. Elige qué columnas usar como clave virtual para identificar cada fila al actualizar o eliminar.`,
  chooseColumns: "Columnas de la clave virtual",
  selectAll: "Seleccionar todas",
  clearSelection: "Limpiar selección",
  useAllColumns: "Usar todas las columnas",
  confirm: "Aplicar clave virtual",
  applying: "Aplicando…",
  remove: "Quitar clave virtual",
  cancel: "Cancelar",
  nullableBadge: "admite nulos",
  safetyNote: "Si una actualización o eliminación afecta a más de una fila (o a ninguna), Prism cancela y revierte el guardado de forma segura.",
  defineButton: "Definir clave virtual…",
  configureButton: (count: number) => (count === 1 ? "Clave virtual (1 columna)" : `Clave virtual (${count} columnas)`),
  pendingHint: "Guarda o descarta los cambios pendientes antes de cambiar la clave virtual.",
  headerTooltip: (columns: readonly string[]) => `Clave única: CLAVE PRIMARIA VIRTUAL ${columns.join(",")}`,
  headerMark: "clave primaria virtual",
};
