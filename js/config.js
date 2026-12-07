/* ============================================================
   CONFIGURACIÓN DEL SITIO — editar acá, no en el resto del código
   ============================================================ */
window.NI_CONFIG = {
  // --- Backend (Supabase) ---------------------------------------
  // Mientras estén vacíos, el sitio funciona en "modo demostración":
  // los registros se guardan sólo en el navegador de quien prueba.
  SUPABASE_URL: "https://ogacrfypfaeqfzwcbbyb.supabase.co",
  // Clave pública (anon): es segura en el navegador; los permisos los controla la base.
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9nYWNyZnlwZmFlcWZ6d2NiYnliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNDg0MDEsImV4cCI6MjExMTkyNDQwMX0.v7IOtEweRCaK_nqeBNb94_6RKKoLcQIZ5INBw22gZ0c",

  // --- Datos de contacto ----------------------------------------
  instagram: "",
  email: "hola@corredorespublicos.com.ar",
  whatsapp: "",       // ej: "5493487000000" (sin + ni espacios)

  // Partidos de la jurisdicción (para el formulario de registro)
  partidos: ["Zárate", "Campana", "Escobar", "Exaltación de la Cruz", "Otro"]
};
