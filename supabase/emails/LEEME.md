# Emails de acceso (Supabase Auth)

Plantillas en español con el estilo del sitio. Se cargan en Supabase → Authentication → Emails (Templates):
copiar el asunto y pegar el HTML completo en el editor de cada plantilla.

| Archivo | Plantilla en Supabase | Asunto |
|---|---|---|
| `1-confirmar-registro.html` | Confirm signup | Confirmá tu email · corredorespublicos |
| `2-recuperar-clave.html` | Reset password | Restablecé tu contraseña · corredorespublicos |
| `3-cambio-email.html` | Change email address | Confirmá tu nuevo email · corredorespublicos |

Importante: el correo gratuito de Supabase sólo envía a miembros del equipo de la organización.
Para que les llegue a todos los colegas hay que configurar un SMTP propio (Authentication → Emails → SMTP Settings).
