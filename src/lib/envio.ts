import "server-only";
import nodemailer from "nodemailer";
import { digitos } from "./formato";

export type Anexo = { nome: string; tipo: string; conteudo: Buffer };
const env = process.env;
export const whatsappConfigurado = () => !!(env.EVOLUTION_URL && env.EVOLUTION_INSTANCIA && env.EVOLUTION_CHAVE);
export const emailConfigurado = () => !!(env.SMTP_HOST && env.SMTP_REMETENTE);

export async function enviarWhatsapp(numero: string, texto: string, anexos: Anexo[] = []) {
  const chamar = async (rota: string, corpo: object) => {
    const r = await fetch(`${env.EVOLUTION_URL!.replace(/\/$/, "")}/message/${rota}/${encodeURIComponent(env.EVOLUTION_INSTANCIA!)}`, {
      method: "POST", headers: { "content-type": "application/json", apikey: env.EVOLUTION_CHAVE! }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(25_000), cache: "no-store",
    });
    if (!r.ok) throw new Error(r.status === 400 ? "O número não tem WhatsApp ou o aparelho está desconectado." : `O serviço de WhatsApp recusou o envio (código ${r.status}).`);
  };
  await chamar("sendText", { number: digitos(numero), text: texto });
  for (const a of anexos) await chamar("sendMedia", { number: digitos(numero), mediatype: "document", mimetype: a.tipo, media: a.conteudo.toString("base64"), fileName: a.nome });
}

export async function enviarEmail(para: string, assunto: string, texto: string, anexos: Anexo[] = []) {
  const porta = Number(env.SMTP_PORTA || 465);
  const transporte = nodemailer.createTransport({
    host: env.SMTP_HOST, port: porta, secure: porta === 465, connectionTimeout: 15_000, socketTimeout: 25_000,
    ...(env.SMTP_USUARIO ? { auth: { user: env.SMTP_USUARIO, pass: env.SMTP_SENHA } } : {}),
  });
  await transporte.sendMail({ from: env.SMTP_REMETENTE, to: para, subject: assunto, text: texto, attachments: anexos.map((a) => ({ filename: a.nome, content: a.conteudo, contentType: a.tipo })) });
}
