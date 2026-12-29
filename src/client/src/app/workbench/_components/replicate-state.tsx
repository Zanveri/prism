import { AlertIcon } from "@/components/ui";

import { isReplicateActive, stateText } from "../_lib/replicates";

/** O estado de um replicate ou de um participante, com um sinal quando pede atenção (RN-REPL-005): a cor sozinha não diz nada a quem não a distingue. */
export function ReplicateState({ state }: { state: string | null }) {
  if (isReplicateActive(state)) return <span>{stateText(state)}</span>;

  return (
    <span className="inline-flex items-center gap-1 align-top font-medium text-accent">
      <AlertIcon className="flex-none" />
      {stateText(state)}
    </span>
  );
}
