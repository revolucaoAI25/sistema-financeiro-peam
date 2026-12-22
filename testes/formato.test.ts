import { expect, it } from "vitest";
import { centavos, diaNoMes, documentoValido, fimDoMes, lerMes, lerValor, somaMes, telefone } from "@/lib/formato";

it("lê valores digitados à brasileira", () => {
  expect(lerValor("1.234,56")).toBe(1234.56);
  expect(lerValor("R$ 1.234")).toBe(1234);
  expect(lerValor("1234.56")).toBe(1234.56);
  expect(lerValor("12,5%")).toBe(12.5);
  expect(lerValor("-0,99")).toBe(-0.99);
  expect(lerValor("doze")).toBeNaN();
  expect(lerValor("")).toBeNaN();
});
it("arredonda centavos", () => { expect(centavos(1.005)).toBe(1.01); expect(centavos(-1.005)).toBe(-1.01); expect(centavos(0)).toBe(0); });
it("navega entre meses", () => {
  expect(somaMes("2030-01-01", -1)).toBe("2029-12-01");
  expect(fimDoMes("2028-02-01")).toBe("2028-02-29");
  expect(diaNoMes("2030-02-01", 31)).toBe("2030-02-28");
  expect(lerMes("2030-13", "2030-01-01")).toBe("2030-01-01");
});
it("valida CPF e CNPJ", () => {
  expect(documentoValido("529.982.247-25")).toBe(true);
  expect(documentoValido("529.982.247-24")).toBe(false);
  expect(documentoValido("11.222.333/0001-81")).toBe(true);
  expect(documentoValido("111.111.111-11")).toBe(false);
});
it("formata telefone com ou sem código do país", () => expect(telefone("5531999998888")).toBe("(31) 99999-8888"));
