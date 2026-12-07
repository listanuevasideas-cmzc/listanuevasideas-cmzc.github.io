// Envía la respuesta a un mensaje (contacto o consultas) desde la casilla del sitio, con el diseño de los correos de acceso.
// La pueden usar el administrador y los Colaboradores. Pedido: { id: <mensaje>, texto: "..." }.
// Usa los secretos SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS (los mismos que las otras funciones de correo).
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
const F = "font-family:Helvetica,Arial,sans-serif;";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await sb.auth.getUser(token);
  if (!auth?.user) return resp({ error: "Sesión vencida. Volvé a ingresar." }, 401);
  const { data: yo } = await sb.from("perfiles").select("nombre, apellido, rol, estado, ver_agenda").eq("id", auth.user.id).single();
  const puede = yo?.estado === "aprobado" && (yo.rol === "admin" || yo.ver_agenda === true);
  if (!puede) return resp({ error: "Sólo el administrador y los colaboradores pueden responder." }, 403);
  const quien = [yo.nombre, yo.apellido].filter(Boolean).join(" ") || auth.user.email;

  const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
  if (!user || !pass) return resp({ error: "Falta configurar el correo (secretos SMTP)." }, 503);

  const { id, texto } = await req.json().catch(() => ({}));
  if (!Number.isInteger(id)) return resp({ error: "Pedido inválido." }, 400);
  const cuerpo = String(texto ?? "").replace(/\r/g, "").trim();
  if (!cuerpo) return resp({ error: "Escribí la respuesta." }, 400);
  if (cuerpo.length > 5000) return resp({ error: "La respuesta es demasiado larga (máximo 5000 caracteres)." }, 400);

  const { data: m } = await sb.from("mensajes").select("id, nombre, email, mensaje, creado").eq("id", id).maybeSingle();
  if (!m) return resp({ error: "No se encontró el mensaje." }, 404);
  const para = String(m.email ?? "").trim();
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(para)) return resp({ error: "Ese mensaje no tiene un email válido para responder." }, 400);

  const fecha = new Date(m.creado).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric", month: "long", year: "numeric" });
  const parrafos = cuerpo.split(/\n\s*\n/).map((p) => `<p style="margin:0 0 16px;${F}font-size:16px;line-height:1.6;color:#33415c;">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const original = m.mensaje ? `<tr><td style="padding:0 36px 28px;">
        <p style="margin:0 0 8px;${F}font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#8a96a8;">Tu mensaje del ${esc(fecha)}</p>
        <div style="border-left:3px solid #c9a66b;padding:10px 14px;background:#fbfbf9;${F}font-size:14px;line-height:1.6;color:#5c6b80;">${esc(m.mensaje).replace(/\n/g, "<br>")}</div>
      </td></tr>` : "";
  const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Respuesta a tu mensaje</title></head>
<body style="margin:0;padding:0;background:#f6f5f1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ea;border-radius:14px;overflow:hidden;">
      <tr><td bgcolor="#0d1b2a" style="background-color:#0d1b2a;padding:28px 36px 26px;">
        <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;line-height:1.1;color:#ffffff;">corredorespublicos</p>
        <p style="margin:6px 0 0;${F}font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9a66b;">Un espacio entre colegas</p>
      </td></tr>
      <tr><td style="padding:36px 36px 12px;">
        <div style="${F}font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#c9a66b;margin-bottom:12px;">Consultas y propuestas</div>
        <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;line-height:1.2;color:#0d1b2a;">Respuesta a tu mensaje</h1>
        ${parrafos}
      </td></tr>
      ${original}
      <tr><td style="padding:20px 36px;background:#fbfbf9;border-top:1px solid #e3e6ea;">
        <p style="margin:0;${F}font-size:13px;line-height:1.5;color:#5c6b80;">Si quer&#233;s seguir la conversaci&#243;n, respond&#233; este correo.</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:18px auto 0;${F}font-size:11px;line-height:1.5;color:#8a96a8;text-align:center;">
      corredorespublicos, un espacio de martilleros para colegas de la jurisdicci&#243;n Z&#225;rate&#8211;Campana.<br>
      No es el sitio oficial del Colegio de Martilleros y Corredores P&#250;blicos. &#183; <a href="${SITIO}" style="color:#8a96a8;">Ir al sitio</a>
    </p>
  </td></tr>
</table>
</body>
</html>`;
  const text = `${cuerpo}\n\n—\nTu mensaje del ${fecha}:\n${m.mensaje ?? ""}\n\ncorredorespublicos · ${SITIO}\n(no es el sitio oficial del Colegio de Martilleros y Corredores Públicos)`;

  // Puerto 465: Supabase bloquea el 587 en las funciones.
  const puerto = Number(Deno.env.get("SMTP_PORT") ?? 465); // 465 = SSL; otro puerto = STARTTLS
  try {
    await nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com", port: puerto, secure: puerto === 465, auth: { user, pass } }).sendMail({
      from: { name: "Corredores Publicos", address: user },
      to: para,
      replyTo: user,
      subject: "Re: tu mensaje a corredorespublicos",
      html, text,
    });
  } catch (err) {
    console.error("no se pudo enviar", (err as Error).message);
    return resp({ error: "No se pudo enviar la respuesta. Probá de nuevo en un rato." }, 502);
  }
  await sb.from("mensajes").update({ leido: true, respuesta: cuerpo, respondido: new Date().toISOString(), respondido_por: quien }).eq("id", id);
  return resp({ ok: true, para });
});
