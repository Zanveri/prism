import { z } from "zod";

/**
 * Os replicates do servidor do Informix (RN-REPL-001 a 004), como a API os devolve. Os códigos (`A`, `T`, `I`…) vêm como o banco os guarda: quem os escreve por
 * extenso é o `replicates.ts`, e um código que ele não conhece aparece como veio. O que é acréscimo (as datas, os conjuntos, o `SELECT`, o grupo do servidor)
 * vem nulo quando o banco não o diz.
 */
const text = z.string().nullish().transform((value) => value ?? null);
const number = z.number().nullish().transform((value) => value ?? null);

export const replicateParticipantSchema = z.object({
  server: z.string(),
  state: text,
  mode: text,
  asTableOwner: z.boolean(),
  database: text,
  owner: text,
  table: text,
  select: text,
});

export type ReplicateParticipant = z.infer<typeof replicateParticipantSchema>;

export const replicateSchema = z.object({
  id: z.number(),
  name: z.string(),
  state: text,
  master: z.boolean(),
  shadowOf: text,
  conflictRule: text,
  secondaryConflictRule: text,
  storedProcedure: text,
  frequency: z.object({ type: text, days: number, hours: number, minutes: number }),
  scope: text,
  ats: z.boolean(),
  ris: z.boolean(),
  fireTriggers: z.boolean(),
  fullRow: z.boolean(),
  createdAt: text,
  modifiedAt: text,
  sets: z.array(z.string()).nullish().transform((value) => value ?? null),
  participants: z.array(replicateParticipantSchema),
});

export type Replicate = z.infer<typeof replicateSchema>;

export const replicatesInfoSchema = z.object({
  /** Falso: o servidor não usa replicação. Não é erro. */
  configured: z.boolean(),
  /** Falso: o banco da sessão não tem log, e o Informix não deixa ler a replicação a partir dele (RN-REPL-004). */
  databaseLogged: z.boolean(),
  /** Falso: a replicação está parada, e o que se vê é a definição. Nulo: o banco não disse. */
  running: z.boolean().nullable(),
  server: text,
  replicates: z.array(replicateSchema),
});

export type ReplicatesInfo = z.infer<typeof replicatesInfoSchema>;
