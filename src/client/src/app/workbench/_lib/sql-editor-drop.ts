/**
 * Registro de editores SQL montados que aceitam soltar colunas arrastadas da grade de resultados.
 * Segue o mesmo padrão de `live-editors.ts`: cada `SqlEditor` se registra ao montar e se remove ao desmontar,
 * permitindo que a grade detecte quando o ponteiro está sobre o editor SQL, mostre o cursor de soltura
 * na posição exata do texto e insira as colunas separadas por vírgula.
 */

export type DropPoint = { x: number; y: number };

export type SqlEditorDropTarget = {
  /** Elemento raiz do editor na página, usado para hit-testing e para verificar se está visível. */
  dom: () => HTMLElement | null;
  /** Mostra o indicador visual de onde o texto será inserido no ponto do ponteiro. */
  previewDrop: (point: DropPoint) => void;
  /** Limpa o indicador visual de soltura. */
  clearDrop: () => void;
  /** Insere o texto na posição do ponteiro e leva o foco para o editor. Retorna verdadeiro se inseriu. */
  dropText: (point: DropPoint, text: string) => boolean;
};

export function createSqlEditorDropRegistry() {
  const targets = new Set<SqlEditorDropTarget>();

  function register(target: SqlEditorDropTarget): () => void {
    targets.add(target);
    return () => {
      target.clearDrop();
      targets.delete(target);
    };
  }

  /**
   * Encontra o editor SQL visível sob o ponto `(x, y)` na janela de `doc`.
   * Ignora editores escondidos (`display: none`, abas inativas ou minimizadas: rect sem área).
   */
  function findAt(point: DropPoint, doc?: Document | null): SqlEditorDropTarget | null {
    for (const target of targets) {
      const element = target.dom();
      if (element === null) continue;
      if (doc != null && element.ownerDocument !== doc) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) {
        return target;
      }
    }
    return null;
  }

  function clearAll(): void {
    for (const target of targets) target.clearDrop();
  }

  return { register, findAt, clearAll };
}

export const sqlEditorDropTargets = createSqlEditorDropRegistry();
