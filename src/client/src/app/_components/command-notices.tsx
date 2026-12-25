import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

import { openFromNotice } from "@/app/workbench/_lib/command-notice";
import { useWorkbench } from "@/app/workbench/_lib/workbench-state";
import { pathsConfig } from "@/config/paths.config";
import { onCommandNoticeOpened } from "@/lib/api/bridge";

/**
 * O clique no aviso do sistema de um comando desta janela (RN-NOTIF-003). Fica ao lado do provedor da área de trabalho (`routes.tsx`), como o `TabHistory`,
 * porque vale também com as Configurações ou o Construir por cima, e não desenha nada.
 */
export function CommandNotices() {
  const { tabs, setActiveTab } = useWorkbench();
  const navigate = useNavigate();
  const pathname = useLocation().pathname;

  // O que vale na hora do clique é o da última renderização; o ouvinte é um só.
  const open = useRef<(tabId: string) => void>(() => {});
  useEffect(() => {
    open.current = (tabId) => openFromNotice({ tabId, tabs, pathname, setActiveTab, goToWorkbench: () => void navigate(pathsConfig.workbench) });
  });
  useEffect(() => onCommandNoticeOpened((tabId) => open.current(tabId)), []);

  return null;
}
