// Avisa por email a un matriculado/a que su acceso ya está habilitado.
// Pedido: { id: <uuid del perfil> }. Sale desde la casilla del sitio con el mismo estilo que el mail de confirmación.
// Dos formas de uso:
//  - Automática: un disparador de la base la llama cuando alguien pasa a "aprobado". Sin sesión; sólo envía si la
//    persona está aprobada y todavía no se le avisó (se "reclama" con acceso_avisado, así nunca se manda dos veces).
//  - Manual: el botón Avisar del administrador (con su sesión), que sirve también para reenviar.
// Usa los secretos SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS (los mismos que enviar-curso y aviso-mensaje).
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

  // ¿Lo pide el administrador desde el panel? (si no, es el aviso automático)
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  let esAdmin = false;
  if (token) {
    const { data: auth } = await sb.auth.getUser(token);
    if (auth?.user) {
      const { data: yo } = await sb.from("perfiles").select("rol, estado").eq("id", auth.user.id).single();
      esAdmin = yo?.rol === "admin" && yo?.estado === "aprobado";
    }
  }

  const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
  if (!user || !pass) return resp({ error: "Falta configurar el correo (secretos SMTP)." }, 503);

  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return resp({ error: "Pedido inválido." }, 400);
  let p: { nombre: string | null; email: string | null; estado?: string } | null;
  if (esAdmin) {
    ({ data: p } = await sb.from("perfiles").select("nombre, email, estado").eq("id", id).maybeSingle());
    if (!p) return resp({ error: "No se encontró a la persona." }, 404);
    if (p.estado !== "aprobado") return resp({ error: "Primero hay que aprobar el registro." }, 400);
    if (!p.email) return resp({ error: "Esa persona no tiene email cargado." }, 400);
  } else {
    // Automático: se reclama el aviso marcándolo; si ya estaba marcado, no hay nada que mandar
    ({ data: p } = await sb.from("perfiles").update({ acceso_avisado: new Date().toISOString() })
      .eq("id", id).eq("estado", "aprobado").is("acceso_avisado", null).not("email", "is", null).select("nombre, email").maybeSingle());
    if (!p) return resp({ ok: false, estado: "nada para avisar" });
  }

  const link = `${SITIO}acceso.html`;
  const saludo = p.nombre ? `Hola ${esc(p.nombre)}:` : "Hola:";
  const fuente = "font-family:Helvetica,Arial,sans-serif;";
  const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Tu acceso ya est&#225; habilitado</title></head>
<body style="margin:0;padding:0;background:#f6f5f1;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Verificamos tu matr&#237;cula: ya pod&#233;s ingresar.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ea;border-radius:14px;overflow:hidden;">
      <tr><td bgcolor="#0d1b2a" style="background-color:#0d1b2a;padding:28px 36px 26px;">
        <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;line-height:1.1;color:#ffffff;">corredorespublicos</p>
        <p style="margin:6px 0 0;${fuente}font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9a66b;">Un espacio entre colegas</p>
      </td></tr>
      <tr><td style="padding:36px 36px 8px;">
        <div style="${fuente}font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#c9a66b;margin-bottom:12px;">&#193;rea de colegas</div>
        <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;line-height:1.2;color:#0d1b2a;">Tu acceso ya est&#225; habilitado</h1>
        <p style="margin:0 0 16px;${fuente}font-size:16px;line-height:1.6;color:#33415c;">${saludo}</p><p style="margin:0 0 16px;${fuente}font-size:16px;line-height:1.6;color:#33415c;">Verificamos tu matr&#237;cula y ya pod&#233;s ingresar al &#225;rea privada: modelos de documentos, calculadoras y capacitaciones.</p>
      </td></tr>
      <tr><td style="padding:8px 36px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#1d4ed8;">
          <a href="${link}" style="display:inline-block;padding:14px 28px;${fuente}font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">Ingresar al sitio</a>
        </td></tr></table>
      </td></tr>
      <tr><td style="padding:0 36px 32px;">
        <p style="margin:0 0 8px;${fuente}font-size:13px;line-height:1.5;color:#5c6b80;">Si el bot&#243;n no funciona, copi&#225; y peg&#225; este enlace en tu navegador:</p>
        <p style="margin:0;${fuente}font-size:12px;line-height:1.5;word-break:break-all;"><a href="${link}" style="color:#1d4ed8;">${link}</a></p>
      </td></tr>
      <tr><td style="padding:20px 36px;background:#fbfbf9;border-top:1px solid #e3e6ea;">
        <p style="margin:0;${fuente}font-size:13px;line-height:1.5;color:#5c6b80;">Si ten&#233;s alguna consulta, respond&#233; este correo.</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:18px auto 0;${fuente}font-size:11px;line-height:1.5;color:#8a96a8;text-align:center;">
      corredorespublicos, un espacio de martilleros para colegas de la jurisdicci&#243;n Z&#225;rate&#8211;Campana.<br>
      No es el sitio oficial del Colegio de Martilleros y Corredores P&#250;blicos. &#183; <a href="${SITIO}" style="color:#8a96a8;">Ir al sitio</a>
    </p>
  </td></tr>
</table>
</body>
</html>`;
  const text = `${p.nombre ? `Hola ${p.nombre}:` : "Hola:"}\n\nVerificamos tu matrícula y ya podés ingresar al área privada de corredorespublicos: modelos de documentos, calculadoras y capacitaciones.\n\nIngresá acá: ${link}\n\nSi tenés alguna consulta, respondé este correo.\n\ncorredorespublicos (no es el sitio oficial del Colegio de Martilleros y Corredores Públicos).`;

  // Puerto 465: Supabase bloquea el 587 en las funciones.
  const puerto = Number(Deno.env.get("SMTP_PORT") ?? 465); // 465 = SSL; otro puerto = STARTTLS
  try {
    await nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com", port: puerto, secure: puerto === 465, auth: { user, pass } }).sendMail({
      from: { name: "Corredores Publicos", address: user },
      to: p.email!,
      replyTo: user,
      subject: "Tu acceso ya está habilitado · corredorespublicos",
      html, text,
    });
  } catch (err) {
    console.error("no se pudo enviar", (err as Error).message);
    if (!esAdmin) await sb.from("perfiles").update({ acceso_avisado: null }).eq("id", id); // queda pendiente
    return resp({ error: "No se pudo enviar el correo. Probá de nuevo en un rato." }, 502);
  }
  if (esAdmin) await sb.from("perfiles").update({ acceso_avisado: new Date().toISOString() }).eq("id", id);
  return resp({ ok: true, para: p.email });
});
