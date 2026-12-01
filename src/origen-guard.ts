/**
 * "Cómo se enteró" se pregunta UNA vez y nunca a quien llegó de un anuncio.
 *
 * Caso real (24/11/2026): una paciente de un anuncio de Instagram dio nombre,
 * edad, ciudad y correo, y el bot le preguntó tres veces cómo se enteró. Dijo
 * "Porque tanta insistencia en eso" y luego "ya no me dieron ganas de ir con
 * el Dr.", y nunca se la pasó a Alexandra. El prompt ya lo prohíbe y no basta:
 * en la prueba del 30-nov el modelo lo volvió a preguntar con el origen en su
 * ficha (1 de 2) y repitió la pregunta cuando ya la había hecho (2 de 2).
 * Aquí se quita la pregunta antes de mandar.
 */

import type { ChatMessage } from './types';

const PREGUNTA_ORIGEN = /c[oó]mo\s+(se\s+)?(enter[oó]|nos\s+conoci[oó]|supo\s+de\s+nosotros)/i;
/** La lista de opciones que el modelo suele pegar después de la pregunta. */
const OPCIONES_ORIGEN = /instagram,\s*google|una\s+recomendaci[oó]n,?\s+o\s+de\s+otra\s+forma/i;

/** El bot ya le preguntó cómo se enteró en algún mensaje anterior. */
export function yaPreguntoOrigen(history: ChatMessage[]): boolean {
  return history.some((m) => m.role === 'assistant' && PREGUNTA_ORIGEN.test(m.content));
}

/** Quita la pregunta de cómo se enteró, sin tocar el resto del mensaje. */
export function quitarPreguntaDeOrigen(texto: string): { texto: string; quitado: boolean } {
  if (!PREGUNTA_ORIGEN.test(texto)) return { texto, quitado: false };
  const parrafos = texto
    .split(/\n{2,}/)
    .map((p) =>
      p
        // Dentro de una lista de datos: "..., su correo y cómo se enteró de nosotros?"
        .replace(/,?\s+y\s+c[oó]mo\s+se\s+enter[oó](\s+(de\s+nosotros|del\s+consultorio))?(?=\s*\?)/gi, (m) => (m ? '\u0000' : m))
        // y la lista vuelve a cerrar con "y": "su edad, su ciudad?" → "su edad y su ciudad?"
        .replace(/,\s+([^,?]+)\u0000/g, ' y $1')
        .replace(/\u0000/g, '')
        .split(/(?<=[.!?])\s+/)
        .filter((o) => !PREGUNTA_ORIGEN.test(o) && !OPCIONES_ORIGEN.test(o))
        .join(' ')
        .trim()
    )
    .filter(Boolean);
  return { texto: parrafos.join('\n\n'), quitado: true };
}
