import { NextResponse, type NextRequest } from "next/server";
import { usuarioAtual } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";

/** Abre um arquivo privado com link que vale um minuto. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/documento/[id]">) {
  if (!(await usuarioAtual())) return new NextResponse("Entre no sistema para abrir o arquivo.", { status: 401 });
  const { id } = await params;
  const db = await banco();
  const caminho = req.nextUrl.searchParams.get("caminho");
  const consulta = db.from("documentos").select("caminho, nome");
  const { data: doc } = await (id === "nota" ? consulta.eq("caminho", caminho ?? "") : consulta.eq("id", id)).maybeSingle();
  if (!doc) return new NextResponse("Arquivo não encontrado.", { status: 404 });
  const { data, error } = await db.storage.from("documentos").createSignedUrl(doc.caminho, 60);
  if (error) return new NextResponse("Não foi possível abrir o arquivo agora.", { status: 502 });
  return NextResponse.redirect(data.signedUrl);
}
