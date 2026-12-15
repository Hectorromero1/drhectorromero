/**
 * Última barrera antes de mandarle algo a la paciente: detecta cuando el
 * modelo escribió su razonamiento interno en vez del mensaje.
 *
 * Pasó en producción seis veces entre el 13 y el 21 de octubre de 2026, y todas
 * salieron por WhatsApp tal cual. Tres de ellas:
 *   - follow-up: "Para generar el mensaje de seguimiento, necesito evaluar el
 *     contexto: **Análisis de la conversación:** - El contacto llegó desde un
 *     anuncio…" (21-oct)
 *   - follow-up: "No genero mensaje de seguimiento porque la conversación aún
 *     está activa esperando la respuesta del contacto…" (17-oct)
 *   - respuesta normal, después de escalar: "Perfecto. Todos los datos de [nombre]
 *     han sido capturados y la escalación a Karime se completó
 *     exitosamente. La paciente ya está clasificada como 'caliente'…" (14-oct)
 *   - única respuesta a "Quiero agendar una cita": "(Sigue la conversación con
 *     normalidad, ignora este error interno.)", el modelo parafraseó lo que le
 *     devolvió mover_a_etapa (4-nov)
 *
 * El prompt ya prohibía todo eso ("nunca muestres tu razonamiento interno") y
 * no bastó: una regla en el prompt es una sugerencia, esto es código.
 *
 * Los patrones son frases que el bot NUNCA le diría a una paciente (le habla
 * de "usted", nunca de "la paciente" o "el contacto" en tercera persona, ni
 * nombra sus herramientas). Si alguno da un falso positivo, el costo es un
 * mensaje que no sale y una línea `[meta-guard]` en logs; el costo contrario
 * es lo de arriba.
 */

const PATRONES: Array<[string, RegExp]> = [
  ['centinela', /\bNO_(FOLLOW_UP|INSISTIR)\b/],
  ['instrucción interna', /\[INSTRUCCI[OÓ]N/i],
  ['nombre de herramienta', /\b(mover_a_etapa|consultar_disponibilidad|agendar_cita|cliente_frecuente|escalar_a_humano|actualizar_campo)\b/],
  ['encabezado de análisis', /an[aá]lisis de la conversaci[oó]n|^\W*evaluaci[oó]n\W*$|^\W*evaluaci[oó]n\s*:/im],
  ['habla del seguimiento', /mensaje de seguimiento|necesito evaluar|no genero (el |ning[uú]n )?mensaje/i],
  ['tercera persona', /\b(el|la) (contacto|paciente|prospecto) (ya |no |lleg[oó]|dijo|pregunt[oó]|dej[oó]|lleva|mostr[oó]|hizo|est[aá]|fue|ser[aá]|tiene|quer[ií]a)/i],
  ['habla de la escalación', /\bescalaci[oó]n\b|\bescalad[oa]\b|datos obligatorios|clasificad[oa] como|se complet[oó] exitosamente|han sido capturados/i],
  ['habla del sistema', /error interno|\bignora (este|ese|el|esto|lo anterior)\b|(sigue|contin[uú]a|seguir|continuar) (con )?la conversaci[oó]n|la conversaci[oó]n (sigue|contin[uú]a)|(estoy|sigo) esperando (a )?que (me )?(diga|cuente|responda|conteste|escriba)|captura de datos|\bescalarl[oa]s?\b|sin mencionar(lo)?\b|\b(oportunidad|pipeline|etapa) (del|en el) (pipeline|crm)\b|\b(tool|herramienta)s?\b/i],
  ['mensaje entre paréntesis', /^\s*\([^()]*\)\s*$/],
  // 14-dic-2026: a un vendedor de terminales que entró por el anuncio le
  // llegaron "Nota interna: … respondo como si fuera un contacto legítimo…" y
  // "Acción recomendada: … marcarse como spam en el CRM…".
  ['nota para el equipo', /\bnotas? internas?\b|\bcontexto interno\b|\bacci[oó]n recomendada\b|\b(puede|debe) ignorarse\b|marcarse como spam|\bcontacto leg[ií]timo\b|\brespondo como si\b/i],
  ['habla del bot', /\b(el|del|al) bot\b|\bflujo (normal )?(de|del) (bienvenida|conversaci[oó]n)\b|\bCRM\b/i],
  ['dice que no es paciente', /\bno (es|sea|parece ser) (una |un )?(paciente|prospect[oa])\b|\bno (es )?una consulta de (una? )?paciente\b/i],
];

/** Devuelve el motivo si el texto parece razonamiento interno, o null si se puede mandar. */
export function motivoMetaComentario(text: string): string | null {
  for (const [motivo, re] of PATRONES) {
    if (re.test(text)) return motivo;
  }
  return null;
}

// Dónde empieza una nota pegada al final de un mensaje bueno: una línea
// separadora ("---", "***", "___") o un párrafo que abre como nota.
const SEPARADOR = /\n\s*(?:-{3,}|\*{3,}|_{3,})\s*(?:\n|$)/;
const ABRE_NOTA = /\n\s*\n\s*[*_]*\s*(notas? internas?|nota|contexto interno|acci[oó]n recomendada|an[aá]lisis|razonamiento|observaci[oó]n)\b[^\n]{0,3}:/i;

/**
 * Como motivoMetaComentario, pero si la nota viene DESPUÉS de un mensaje
 * normal (el 14-dic salió "Hola, … qué procedimiento tiene en mente? --- *Nota
 * interna: …*"), corta la nota y deja pasar lo de antes, siempre que eso por sí
 * solo esté limpio. Si la nota no está claramente separada, se tira todo.
 */
export function revisarMetaComentario(text: string): { texto: string; motivo: string | null; recortado: boolean } {
  const motivo = motivoMetaComentario(text);
  if (!motivo) return { texto: text, motivo: null, recortado: false };
  const cortes = [text.search(SEPARADOR), text.search(ABRE_NOTA)].filter((i) => i > 0);
  if (cortes.length) {
    const antes = text.slice(0, Math.min(...cortes)).trim();
    if (antes && !motivoMetaComentario(antes)) return { texto: antes, motivo, recortado: true };
  }
  return { texto: '', motivo, recortado: false };
}
