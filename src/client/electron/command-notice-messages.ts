import { z } from "zod";

/**
 * O que passa entre a tela e o processo principal sobre o aviso de comando demorado (RN-NOTIF-002 e 003), com o mesmo schema dos dois lados. O aviso
 * aparece na tela de bloqueio do sistema: o pedido só tem lugar para o que pode ir nele (o nome da conexão, a duração e a conta de linhas), e quem escreve a
 * frase é o processo principal. O SQL, a mensagem do banco e os dados não têm por onde passar.
 */

/**
 * `prism:command-notice`: `tabId`, a aba a ativar no clique (nula numa exportação ou importação, que não é de uma aba); `connectionName`, nulo com o cofre
 * bloqueado; `rows`, a conta de linhas quando há uma (`more`: o banco tem mais do que as lidas).
 */
export const commandNoticeSchema = z
  .object({
    tabId: z.uuid().nullable(),
    outcome: z.enum(["done", "error"]),
    connectionName: z.string().max(10_000).nullable(),
    elapsedMs: z.number().min(0),
    rows: z.object({ count: z.number().int().min(0), more: z.boolean() }).strict().nullable(),
  })
  .strict();

export type CommandNoticeRequest = z.infer<typeof commandNoticeSchema>;

/** `prism:command-notice-open`: a pessoa clicou no aviso, e a janela que o pediu ativa a aba do comando. */
export const commandNoticeOpenSchema = z.object({ tabId: z.uuid() }).strict();

export type CommandNoticeOpen = z.infer<typeof commandNoticeOpenSchema>;
