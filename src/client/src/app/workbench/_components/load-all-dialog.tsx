import { Button, Dialog } from "@/components/ui";

import { gridSelectionCopy } from "../_lib/grid-selection.copy";

const copy = gridSelectionCopy.loadAll;

type LoadAllDialogProps = {
  /** O total do resultado, quando já se sabe (a pergunta vem antes de começar); nulo, quantas já vieram (a pergunta é a cada 100.000 linhas). */
  total: number | null;
  loaded: number;
  answer: (go: boolean) => void;
};

/** A pergunta do "Carregar todas" num resultado grande (RN-GRADE-030). O foco nasce em "Parar aqui": um Enter solto não segue carregando. */
export function LoadAllDialog({ total, loaded, answer }: LoadAllDialogProps) {
  return (
    <Dialog
      open
      role="alertdialog"
      title={copy.title}
      description={total === null ? copy.unknown(loaded) : copy.known(total)}
      onClose={() => answer(false)}
      footer={
        <>
          <Button autoFocus type="button" variant="secondary" onClick={() => answer(false)}>
            {copy.stop}
          </Button>
          <Button type="button" onClick={() => answer(true)}>
            {total === null ? copy.goOn : copy.start}
          </Button>
        </>
      }
    />
  );
}
