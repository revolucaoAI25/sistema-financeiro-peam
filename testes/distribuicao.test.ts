import { expect, it } from "vitest";
import { lerDistribuicao } from "@/lib/planilhas/distribuicao";

const siglas = (t: string[], area = "privado") => Object.fromEntries(lerDistribuicao(t, area).fatias.map((f) => [f.sigla, f.percentual]));

it("lê os formatos usados na planilha", () => {
  expect(siglas(["AM 30% -  RE 5% - CXP 15%"], "publico")).toEqual({ AM: 0.3, RE: 0.05, CXP: 0.15 });
  expect(siglas(["NAT 20%", "PF 12,50%", "CX 5%"])).toEqual({ NAT: 0.2, PF: 0.125, CX: 0.05 });
  expect(siglas(["AM 9,89% - RE 29,67% - CXP9,89%"], "publico")).toEqual({ AM: 0.0989, RE: 0.2967, CXP: 0.0989 });
  expect(siglas(["AM 29,67% - ANB 9,89%  CX 9,89%"])).toEqual({ AM: 0.2967, ANB: 0.0989, CX: 0.0989 });
  expect(siglas(["PF 29,02% - CX - 8,29%"])).toEqual({ PF: 0.2902, CX: 0.0829 });
});
it("junta a caixinha eleitoral na pública", () => expect(siglas(["AM 30%", "AND 10%", "CXE 10%"], "eleitoral")).toEqual({ AM: 0.3, AND: 0.1, CXP: 0.1 }));
it("separa as observações para conferência", () => expect(lerDistribuicao(["JU 40% - CX 10% (indicação 20% adv parceiro)", "Fulano 3 mil"], "privado").sobra).toEqual(["(indicação 20% adv parceiro)", "Fulano 3 mil"]));
