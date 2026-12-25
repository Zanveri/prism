/**
 * Uma página de mentira feita da marcação que os componentes desenham (`renderToStaticMarkup`), para o que pergunta à página o que ela mostra: o vitest deste projeto
 * não tem DOM. Entende só o que esse código usa: listas de seletores simples (`tag`, `.classe`, `[atributo]`, `[atributo="valor"]`), com ancestral. Escondido é o que tem
 * `hidden`, ou está dentro de quem tem. Só para testes.
 */
type StaticElement = { tagName: string; attributes: ReadonlyMap<string, string>; parent: StaticElement | null };

const voidTags = new Set(["area", "br", "col", "hr", "img", "input", "link", "meta", "wbr"]);

function elementsIn(markup: string): StaticElement[] {
  const elements: StaticElement[] = [];
  let parent = null as StaticElement | null;
  for (const [, closing, tag, rest] of markup.matchAll(/<(\/?)([a-z][\w-]*)((?:[^>"]|"[^"]*")*)>/gi)) {
    if (closing !== "") {
      parent = parent?.parent ?? null;
      continue;
    }
    const attributes = new Map([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(([, name, value = ""]) => [name.toLowerCase(), value]));
    const element: StaticElement = { tagName: tag.toUpperCase(), attributes, parent };
    elements.push(element);
    if (!rest.endsWith("/") && !voidTags.has(tag.toLowerCase())) parent = element;
  }
  return elements;
}

/** O elemento e os que estão em volta dele, do mais perto ao mais longe. */
function* lineage(element: StaticElement): Generator<StaticElement> {
  for (let current: StaticElement | null = element; current !== null; current = current.parent) yield current;
}

function isOne(element: StaticElement, simple: string): boolean {
  const parts = simple.match(/[\w-]+|\.[\w-]+|\[[^\]]+\]/g);
  if (parts === null || parts.join("") !== simple) throw new Error(`seletor que a página de mentira não entende: ${simple}`);
  return parts.every((part) => {
    if (part.startsWith(".")) return (element.attributes.get("class") ?? "").split(/\s+/).includes(part.slice(1));
    if (!part.startsWith("[")) return element.tagName === part.toUpperCase();
    const [name, value] = part.slice(1, -1).split("=");
    return value === undefined ? element.attributes.has(name) : element.attributes.get(name) === value.replaceAll('"', "");
  });
}

function matches(element: StaticElement, selector: string): boolean {
  return selector.split(",").some((alternative) => {
    const chain = alternative.trim().split(/\s+/);
    if (!isOne(element, chain.pop()!)) return false;
    let around = element.parent;
    for (const ancestor of chain.reverse()) {
      while (around !== null && !isOne(around, ancestor)) around = around.parent;
      if (around === null) return false;
      around = around.parent;
    }
    return true;
  });
}

export function staticPage(markup: string): Pick<Document, "querySelector" | "querySelectorAll"> {
  const all = elementsIn(markup).map((element) => ({ element, node: nodeOf(element) }));

  function nodeOf(element: StaticElement): Element {
    return {
      tagName: element.tagName,
      isConnected: true,
      closest: (selector: string) => {
        for (const candidate of lineage(element)) if (matches(candidate, selector)) return nodeOf(candidate);
        return null;
      },
      checkVisibility: () => ![...lineage(element)].some((candidate) => candidate.attributes.has("hidden")),
    } as unknown as Element;
  }

  const found = (selector: string) => all.filter(({ element }) => matches(element, selector)).map(({ node }) => node);
  return { querySelector: (selector: string) => found(selector)[0] ?? null, querySelectorAll: found } as never;
}
