import type { RoutineTabCopy } from "./routine-tab.copy";

export const routineTabCopyEn: RoutineTabCopy = {
  location: (connection: string, database: string, schema: string) => `${connection} / ${database} / ${schema}`,
  actionsLabel: "Routine actions",
  copyCode: "Copy code",
  copied: "Code copied.",
  copyFailed: "The code could not be copied.",
  openInQuery: "Open in a query tab",
  openInQueryHint: "Opens the code in a new tab, without running it",
  language: "Language",
  returns: "Returns",
  parameters: "Parameters",
  columns: { name: "Name", type: "Type", mode: "Direction", defaultValue: "Default" },
  modes: { in: "input", out: "output", inout: "input and output", variadic: "multiple values", return: "return" },
  unnamed: "unnamed",
  unknown: "—",
  code: "Code",
  codeLabel: (name: string) => `Code of ${name}`,
  signatureChanged: (signature: string) => `The routine changed in the database after this tab was opened. It is now ${signature}.`,
  missing: {
    external: "The database does not store the code of this routine: it is an external program.",
    encrypted: "The code of this routine is encrypted in the database and cannot be shown.",
    noPermission: "The database did not return the code of this routine. This account may not have permission to see it.",
    notStored: "The database does not store the code of this routine.",
  },
  note: {
    assembled: "This database stores only the routine body. Prism built the create command from the catalog.",
    assembledWithoutDefaults: "Prism built the create command from the catalog. This database does not report parameter default values: if any parameter has one, it is not shown here.",
  },
};
