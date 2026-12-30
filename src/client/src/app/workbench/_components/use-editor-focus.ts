import { useEffect, useMemo, useRef, type FocusEvent, type RefObject } from "react";

/**
 * Fechar o campo de edição devolve o foco à grade (ou à visão de registro), para as setas e o F2 seguirem dali; não o rouba de quem o levou para outro lugar.
 *
 * O campo que fecha porque a pessoa clicou em outro campo da tela fecha ainda no meio do `blur`, com o foco no corpo da página: pedir o foco ali faria o
 * navegador desistir do campo clicado, e o que ela digitasse entraria na célula. Quem diz para onde o foco vai é o `relatedTarget`, e é por isso que a caixa
 * recebe estes dois ouvintes.
 */
export function useEditorFocus(box: RefObject<HTMLElement | null>, editorOpen: boolean) {
  const wasOpen = useRef(editorOpen);
  const leaving = useRef(false);
  useEffect(() => {
    const element = box.current;
    const page = element?.ownerDocument;
    if (wasOpen.current && !editorOpen && !leaving.current && element != null && page != null && (page.activeElement === page.body || element.contains(page.activeElement))) element.focus({ preventScroll: true });
    wasOpen.current = editorOpen;
  }, [box, editorOpen]);

  return useMemo(
    () => ({
      onBlurCapture: ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>) => {
        leaving.current = relatedTarget !== null && !currentTarget.contains(relatedTarget);
      },
      onFocusCapture: () => {
        leaving.current = false;
      },
    }),
    [],
  );
}
