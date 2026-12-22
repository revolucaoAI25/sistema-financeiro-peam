import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { emailConfigurado, enviarEmail, enviarWhatsapp, whatsappConfigurado } from "@/lib/envio";
import { hoje, mesAtual, somaDias } from "@/lib/formato";
import { montarMensagem, type TipoMensagem } from "@/lib/mensagens";
import { bancoServico } from "@/lib/supabase/servidor";
import type { Configuracao, Titulo } from "@/lib/tipos";

export const maxDuration = 300;

function autorizado(req: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? ""), b = Buffer.from(`Bearer ${segredo}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Roda todo dia: cria o que é do mês e, se ligado, manda lembretes e cobranças. Pode rodar duas vezes sem duplicar. */
export async function GET(req: NextRequest) {
  if (!autorizado(req)) return new Response("Não autorizado", { status: 401 });
  const db = bancoServico();
  const { data: gerado, error } = await db.rpc("gerar_mes", { p_mes: mesAtual() });
  if (error) { console.error("rotina: gerar_mes", error.message); return Response.json({ erro: "gerar_mes" }, { status: 500 }); }
  const { data: cfg } = await db.from("configuracoes").select("*").single<Configuracao>();
  let enviadas = 0, falhas = 0;
  if (cfg?.cobranca_automatica) {
    const h = hoje();
    const dias = new Map<string, TipoMensagem>([[somaDias(h, cfg.lembrete_dias_antes), "lembrete"], ...cfg.cobranca_dias_apos.map((d) => [somaDias(h, -d), "cobranca"] as [string, TipoMensagem])]);
    const { data: titulos } = await db.from("v_titulos").select("*").in("situacao", ["aberto", "parcial", "atrasado"]).in("vencimento", [...dias.keys()]).limit(500).returns<Titulo[]>();
    for (const t of titulos ?? []) {
      const tipo = dias.get(t.vencimento)!;
      const { count } = await db.from("comunicacoes").select("id", { count: "exact", head: true }).eq("titulo_id", t.id).eq("tipo", tipo).gte("criado_em", `${h}T00:00:00-03:00`);
      if (count) continue;
      const texto = montarMensagem(tipo, t, cfg);
      const canais = [t.canal !== "email" && t.whatsapp && whatsappConfigurado() && "whatsapp", t.canal !== "whatsapp" && t.email && emailConfigurado() && "email"].filter((x): x is "whatsapp" | "email" => !!x);
      for (const canal of canais) {
        let erro: string | null = null;
        try {
          if (canal === "whatsapp") await enviarWhatsapp(t.whatsapp!, texto);
          else await enviarEmail(t.email!, tipo === "lembrete" ? `Lembrete de vencimento - ${cfg.escritorio_nome}` : `Pagamento em aberto - ${cfg.escritorio_nome}`, texto);
          enviadas++;
        } catch (e) { erro = e instanceof Error ? e.message.slice(0, 500) : "Falha"; falhas++; }
        await db.from("comunicacoes").insert({ cliente_id: t.cliente_id, titulo_id: t.id, tipo, canal, mensagem: texto, situacao: erro ? "falhou" : "enviada", erro, automatica: true });
      }
    }
  }
  return Response.json({ gerado, enviadas, falhas });
}
