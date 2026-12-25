import { useToast } from "@/components/ui";

import { openSqlFilesInTabs } from "./sql-files";
import { useWorkbench } from "./workbench-state";

/**
 * "Abrir arquivo .sql…" (RN-ARQUIVO-001), do Ctrl+O e do botão da seção Scripts: cada arquivo escolhido vira uma aba, sem conexão, como a consulta nova do
 * Ctrl+N, e a barra do editor pede uma.
 */
export function useOpenSqlFiles(): () => void {
  const { openQueryTab } = useWorkbench();
  const toast = useToast();

  return () => void openSqlFilesInTabs((name, sql) => openQueryTab(null, sql, undefined, name), toast);
}
