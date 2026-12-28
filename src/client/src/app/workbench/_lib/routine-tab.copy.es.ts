import type { RoutineTabCopy } from "./routine-tab.copy";

export const routineTabCopyEs: RoutineTabCopy = {
  location: (connection: string, database: string, schema: string) => `${connection} / ${database} / ${schema}`,
  actionsLabel: "Acciones de la rutina",
  copyCode: "Copiar código",
  copied: "Código copiado.",
  copyFailed: "No se pudo copiar el código.",
  openInQuery: "Abrir en una pestaña de consulta",
  openInQueryHint: "Abre el código en una pestaña nueva, sin ejecutarlo",
  language: "Lenguaje",
  returns: "Retorno",
  parameters: "Parámetros",
  columns: { name: "Nombre", type: "Tipo", mode: "Dirección", defaultValue: "Valor por defecto" },
  modes: { in: "entrada", out: "salida", inout: "entrada y salida", variadic: "varios valores", return: "retorno" },
  unnamed: "sin nombre",
  unknown: "—",
  code: "Código",
  codeLabel: (name: string) => `Código de ${name}`,
  signatureChanged: (signature: string) => `La rutina cambió en la base de datos después de abrir esta pestaña. Ahora es ${signature}.`,
  missing: {
    external: "La base de datos no guarda el código de esta rutina: es un programa externo.",
    encrypted: "El código de esta rutina está cifrado en la base de datos y no se puede mostrar.",
    noPermission: "La base de datos no mostró el código de esta rutina. Es posible que esta cuenta no tenga permiso para verlo.",
    notStored: "La base de datos no guarda el código de esta rutina.",
  },
  note: {
    assembled: "Esta base de datos guarda solo el cuerpo de la rutina. Prism armó el comando de creación a partir del catálogo.",
    assembledWithoutDefaults: "Prism armó el comando de creación a partir del catálogo. Esta base de datos no informa el valor por defecto de los parámetros: si alguno lo tiene, no aparece aquí.",
  },
};
