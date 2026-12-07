// Envía por email la invitación a un curso a los colegas aprobados. Sólo la puede usar el administrador.
// Pedido: { id: <evento>, prueba: true|false }  (prueba = sólo al email del administrador)
// Usa los secretos SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS (los mismos que aviso-mensaje).
// Sin SMTP_HOST/SMTP_PORT usa Gmail (smtp.gmail.com:465), como antes.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.14";

const SITIO = "https://corredorespublicos.com.ar/";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
// Escapa HTML y pasa acentos a entidades, para que ningún correo los rompa
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']|[^\x00-\x7f]/gu, (c) => `&#${c.codePointAt(0)};`);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await sb.auth.getUser(token);
  if (!auth?.user) return resp({ error: "Sesión vencida. Volvé a ingresar." }, 401);
  const { data: yo } = await sb.from("perfiles").select("rol, estado").eq("id", auth.user.id).single();
  if (yo?.rol !== "admin" || yo?.estado !== "aprobado") return resp({ error: "Sólo el administrador puede enviar cursos." }, 403);

  const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
  if (!user || !pass) return resp({ error: "Falta configurar el correo (secretos SMTP)." }, 503);

  const { id, prueba } = await req.json().catch(() => ({}));
  if (!Number.isInteger(id)) return resp({ error: "Pedido inválido." }, 400);
  const { data: e } = await sb.from("eventos").select("*").eq("id", id).maybeSingle();
  if (!e) return resp({ error: "No se encontró el curso." }, 404);
  if (new Date(e.fecha) < new Date()) return resp({ error: "Ese curso ya pasó." }, 400);

  let para: string[] = [auth.user.email!];
  if (prueba !== true) {
    const { data: lista, error } = await sb.from("perfiles").select("email").eq("estado", "aprobado").not("email", "is", null);
    if (error) return resp({ error: "No se pudo leer la lista de colegas." }, 500);
    para = [...new Set(lista.map((p) => String(p.email).trim().toLowerCase()).filter(Boolean))];
  }

  const f = new Date(e.fecha), zona = "America/Argentina/Buenos_Aires";
  const cuando = `${f.toLocaleDateString("es-AR", { timeZone: zona, weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${f.toLocaleTimeString("es-AR", { timeZone: zona, hour: "2-digit", minute: "2-digit", hour12: false })} h`;
  const datos = [cuando, e.modalidad, e.costo].filter(Boolean);
  const link = `${SITIO}panel.html?curso=${e.id}`;
  const imagen = /^https:\/\//.test(e.imagen ?? "") ? `<tr><td><img src="${esc(e.imagen)}" alt="" width="560" style="display:block;width:100%;height:auto"></td></tr>` : "";
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f6f5f1;font-family:Arial,Helvetica,sans-serif;color:#0d1b2a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0d1b2a;color:#fff;padding:18px 28px;font-family:Georgia,serif;font-size:20px">corredorespublicos &#183; Capacitaciones</td></tr>
${imagen}
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:24px;line-height:1.25">${esc(e.titulo)}</h1>
<p style="margin:0 0 16px;font-size:14px;color:#52606d">${datos.map(esc).join("<br>")}</p>
${e.encabezado ? `<p style="margin:0 0 22px;font-size:15px;line-height:1.6">${esc(e.encabezado).replace(/&#13;|\r/g, "").replace(/\n/g, "<br>")}</p>` : ""}
<p style="margin:0 0 22px"><a href="${link}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;padding:13px 26px;border-radius:999px;font-weight:bold">Inscribirme</a></p>
<p style="margin:0;font-size:12px;line-height:1.6;color:#7b8794">Para inscribirte ten&#233;s que estar registrado y aprobado en corredorespublicos.<br>Si el bot&#243;n no funciona, copi&#225; este enlace: ${link}</p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e5e3dc;font-size:12px;color:#7b8794">Recib&#237;s este correo porque ten&#233;s una cuenta en corredorespublicos, un espacio de martilleros. No es el sitio oficial del Colegio.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${e.titulo}\n${datos.join("\n")}\n\n${e.encabezado ?? ""}\n\nInscribite acá: ${link}\n\ncorredorespublicos (no es el sitio oficial del Colegio).`;

  // Puerto 465: Supabase bloquea el 587 en las funciones.
  const puerto = Number(Deno.env.get("SMTP_PORT") ?? 465); // 465 = SSL; otro puerto = STARTTLS
  const smtp = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com", port: puerto, secure: puerto === 465, auth: { user, pass } });
  let enviados = 0;
  try {
    // En tandas con copia oculta: nadie ve las direcciones de los demás
    for (let i = 0; i < para.length; i += 50) {
      const tanda = para.slice(i, i + 50);
      await smtp.sendMail({
        from: { name: "Corredores Publicos", address: user },
        to: prueba === true ? tanda : { name: "Colegas", address: user },
        bcc: prueba === true ? undefined : tanda,
        subject: `${prueba === true ? "[Prueba] " : ""}Capacitación: ${String(e.titulo).replace(/[\r\n]+/g, " ").slice(0, 150)}`,
        html, text,
      });
      enviados += tanda.length;
    }
  } catch (err) {
    console.error("no se pudo enviar", (err as Error).message);
    return resp({ error: `No se pudo enviar el correo (salieron ${enviados} de ${para.length}).` }, 502);
  }
  if (prueba !== true) await sb.from("eventos").update({ enviado: new Date().toISOString() }).eq("id", e.id);
  return resp({ enviados });
});
