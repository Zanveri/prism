import { serversText } from "../../_lib/replicates";
import { replicatesCopy as copy } from "../../_lib/replicates.copy";
import type { Replicate } from "../../_lib/replicates.schema";
import { ReplicateState } from "../replicate-state";

/** As classes da tabela da Estrutura, que quem a desenha dá, para a seção sair na mesma medida das outras. */
type TableClasses = { table: string; header: string; cell: string };

/** RN-REPL-008: os replicates da tabela, com o estado e os servidores; o nome abre a vista Replicates da aba do banco, com ele escolhido. Parada a replicação, um aviso em cima. */
export function ReplicatesSection({ rows, stopped, onOpen, classes }: { rows: readonly Replicate[]; stopped: boolean; onOpen: (name: string) => void; classes: TableClasses }) {
  return (
    <>
      {stopped ? (
        <p role="status" className="border-b border-border px-3 py-1.5 text-xs text-warning">
          {copy.stopped}
        </p>
      ) : null}
      <table className={classes.table}>
        <thead>
          <tr>
            {(["name", "state", "servers"] as const).map((column) => (
              <th key={column} scope="col" className={classes.header}>
                {copy.columns[column]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((replicate) => (
            <tr key={replicate.name}>
              <td className={classes.cell}>
                <button type="button" title={copy.openReplicate(replicate.name)} onClick={() => onOpen(replicate.name)} className="cursor-pointer text-left font-mono font-medium text-ink underline decoration-subtle underline-offset-2 hover:decoration-current">
                  {replicate.name}
                </button>
              </td>
              <td className={classes.cell}>
                <ReplicateState state={replicate.state} />
              </td>
              <td className={`${classes.cell} font-mono text-body`}>{serversText(replicate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
