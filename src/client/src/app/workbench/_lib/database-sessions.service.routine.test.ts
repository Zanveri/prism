import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/prism-api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/prism-api")>()), apiRequest: api.request }));

import { getRoutine } from "./database-sessions.service";

describe("getRoutine (RN-ROTINA-001)", () => {
  const path = () => api.request.mock.lastCall?.[0] as string;

  beforeEach(() => {
    api.request.mockReset();
  });

  it("manda o nome, o tipo e o identificador codificados: eles vêm do banco e podem ter qualquer sinal", () => {
    void getRoutine("s-1", { schema: 'Loja "2"', name: "a/b c?", kind: "package", identifier: "RDB$1&x=(int, text)" });

    expect(path()).toBe("api/user/database-sessions/s-1/schemas/Loja%20%222%22/routines/a%2Fb%20c%3F?kind=package&identifier=RDB%241%26x%3D(int%2C%20text)");
  });

  it("sem identificador, só o nome e o tipo", () => {
    void getRoutine("s-1", { schema: "loja", name: "grava", kind: "procedure", identifier: null });

    expect(path()).toBe("api/user/database-sessions/s-1/schemas/loja/routines/grava?kind=procedure");
  });
});
