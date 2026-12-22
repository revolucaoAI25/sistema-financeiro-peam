/** Cria o primeiro administrador: npm run criar-admin -- email@exemplo.com "Nome" "senha-forte" */
import { createClient } from "@supabase/supabase-js";

const [email, nome, senha] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!email || !nome || !senha || senha.length < 10) { console.error('Uso: npm run criar-admin -- email "Nome" "senha com 10+ caracteres"'); process.exit(1); }
if (!url || !chave) { console.error("Preencha NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY em .env.local"); process.exit(1); }

async function principal() {
  const db = createClient(url!, chave!, { auth: { persistSession: false } });
  const { data, error } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw error;
  const r = await db.from("perfis").insert({ id: data.user.id, email, nome, papel: "admin" });
  if (r.error) { await db.auth.admin.deleteUser(data.user.id); throw r.error; }
  console.log(`Administrador criado: ${email}`);
}
principal().catch((e) => { console.error(e.message); process.exit(1); });
