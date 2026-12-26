import type { SqlFilesCopy } from "./sql-files.copy";

export const sqlFilesCopyEn: SqlFilesCopy = {
  open: {
    action: "Open .sql file…",
    home: "Open .sql file",
    tooLarge: (name: string) => `${name} was not opened: the file is over the 1 MB limit.`,
    notText: (name: string) => `${name} was not opened: it is not a text file.`,
    unreadable: (name: string, reason: string) => `${name} was not opened: ${reason}.`,
    failed: "Could not open the file. Try again.",
  },
  save: {
    action: "Save to file…",
    saved: (name: string) => `File ${name} saved.`,
    failed: (reason: string) => `The file was not saved: ${reason}. The text is still in the tab.`,
    unknownReason: "write error",
  },
};
