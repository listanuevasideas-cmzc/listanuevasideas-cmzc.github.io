// Avisa por email cada mensaje nuevo de la tabla "mensajes".
// Secretos (Supabase → Edge Functions → Secrets): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y AVISO_PARA (a dónde llega el aviso).
// Sin SMTP_HOST/SMTP_PORT usa Gmail (smtp.gmail.com:465), como antes.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.14";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const resp = (estado: string, status = 200) => new Response(JSON.stringify({ estado }), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS"), para = Deno.env.get("AVISO_PARA");
  if (!user || !pass || !para) return resp("faltan secretos", 503);
  const { id } = await req.json().catch(() => ({}));
  if (!Number.isInteger(id)) return resp("pedido inválido", 400);

  // Marca primero y envía después: cada mensaje se avisa una sola vez.
  const { data: m } = await sb.from("mensajes").update({ avisado: true }).eq("id", id).eq("avisado", false).select().maybeSingle();
  if (!m) return resp("nada para avisar");

  const limpio = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").slice(0, 120);
  try {
    // Puerto 465: Supabase bloquea el 587 en las funciones.
    const puerto = Number(Deno.env.get("SMTP_PORT") ?? 465); // 465 = SSL; otro puerto = STARTTLS
    await nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com", port: puerto, secure: puerto === 465, auth: { user, pass } }).sendMail({
      from: { name: "Sitio corredorespublicos", address: user },
      to: para,
      replyTo: /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(m.email ?? "") ? m.email : undefined,
      subject: `Nuevo mensaje (${limpio(m.tipo) || "Contacto"}) de ${limpio(m.nombre) || "sin nombre"}`,
      text: `Nombre: ${m.nombre ?? ""}\nEmail: ${m.email ?? ""}\nMatrícula: ${m.matricula ?? ""}\nTipo: ${m.tipo ?? ""}\n\n${m.mensaje ?? ""}`,
    });
  } catch (e) {
    await sb.from("mensajes").update({ avisado: false }).eq("id", id);
    console.error("no se pudo enviar", (e as Error).message);
    return resp("error de envío", 502);
  }
  return resp("enviado");
});
