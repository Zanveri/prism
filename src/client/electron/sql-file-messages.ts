import { z } from "zod";

import { maxSqlLength } from "./window-messages";

/**
 * O que passa entre a tela e o processo principal ao abrir e salvar arquivos .sql (RN-ARQUIVO-001 a 006), com o mesmo schema dos dois lados. O diálogo do
 * sistema e o disco são do processo principal: **nenhum pedido leva um caminho, e nenhuma resposta devolve um**, só o nome do arquivo e o texto.
 */

const fileName = z.string().min(1).max(1000);

/** Um arquivo escolhido: lido (`name` sem a extensão, o nome da aba) ou recusado (`name` inteiro, para o aviso). */
export const openedSqlFileSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("read"), name: fileName, sql: z.string() }),
  z.object({ status: z.literal("tooLarge"), name: fileName }),
  z.object({ status: z.literal("notText"), name: fileName }),
  z.object({ status: z.literal("unreadable"), name: fileName, message: z.string().max(1000) }),
]);

export type OpenedSqlFile = z.infer<typeof openedSqlFileSchema>;

/** `prism:sql-file-open`: não leva nada; a resposta traz os arquivos na ordem da escolha. */
export const sqlFileOpenReplySchema = z.discriminatedUnion("status", [z.object({ status: z.literal("canceled") }), z.object({ status: z.literal("opened"), files: z.array(openedSqlFileSchema) })]);

export type SqlFileOpenReply = z.infer<typeof sqlFileOpenReplySchema>;

/** `prism:sql-file-save`: o título da aba, de onde sai o nome sugerido, e o texto do editor. */
export const sqlFileSaveRequestSchema = z.object({ name: z.string().max(10_000), sql: z.string().max(maxSqlLength) }).strict();

export type SqlFileSaveRequest = z.infer<typeof sqlFileSaveRequestSchema>;

export const sqlFileSaveReplySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("saved"), fileName }),
  z.object({ status: z.literal("canceled") }),
  z.object({ status: z.literal("failed"), message: z.string().max(1000) }),
]);

export type SqlFileSaveReply = z.infer<typeof sqlFileSaveReplySchema>;
