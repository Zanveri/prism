import { pickCopy } from "@/lib/i18n";

const pt = {
  title: "Acesso rápido",
  searchLabel: "Pesquisar scripts, tabelas, abas e conexões",
  placeholder: "Buscar scripts, tabelas recentes, conexões ou abas…",
  empty: "Nenhum resultado encontrado.",
  generic: "Genérico",
  openBadge: "Aberta",
  newGenericScript: "Novo script genérico",
  newGenericScriptHint: "Abre uma aba de consulta sem conexão",
  newQueryOn: "Nova consulta",
  sections: {
    openTabs: "Abas abertas",
    recentScripts: "Scripts recentes",
    recentTables: "Tabelas recentes",
    connections: "Conexões",
    actions: "Ações rápidas",
  },
  footerHint: "↑↓ navegar · Enter abrir · Esc fechar",
};

const en: typeof pt = {
  title: "Quick open",
  searchLabel: "Search scripts, tables, tabs and connections",
  placeholder: "Search scripts, recent tables, connections or tabs…",
  empty: "No matching items.",
  generic: "Generic",
  openBadge: "Open",
  newGenericScript: "New generic script",
  newGenericScriptHint: "Opens a query tab without a connection",
  newQueryOn: "New query",
  sections: {
    openTabs: "Open tabs",
    recentScripts: "Recent scripts",
    recentTables: "Recent tables",
    connections: "Connections",
    actions: "Quick actions",
  },
  footerHint: "↑↓ navigate · Enter open · Esc close",
};

const es: typeof pt = {
  title: "Acceso rápido",
  searchLabel: "Buscar scripts, tablas, pestañas y conexiones",
  placeholder: "Buscar scripts, tablas recientes, conexiones o pestañas…",
  empty: "No se encontraron resultados.",
  generic: "Genérico",
  openBadge: "Abierta",
  newGenericScript: "Nuevo script genérico",
  newGenericScriptHint: "Abre una pestaña de consulta sin conexión",
  newQueryOn: "Nueva consulta",
  sections: {
    openTabs: "Pestañas abiertas",
    recentScripts: "Scripts recientes",
    recentTables: "Tablas recientes",
    connections: "Conexiones",
    actions: "Acciones rápidas",
  },
  footerHint: "↑↓ navegar · Enter abrir · Esc cerrar",
};

export const quickOpenCopy = pickCopy({ "pt-BR": pt, en, es });
