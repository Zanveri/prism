import type { CommandNoticeCopy } from "./command-notice.copy";

export const commandNoticeCopyEn: CommandNoticeCopy = {
  done: "Command finished",
  error: "Command failed",
  rows: (count, text) => (count === 1 ? "1 row" : `${text} rows`),
  firstRows: (count, text) => (count === 1 ? "first row" : `first ${text} rows`),
};
