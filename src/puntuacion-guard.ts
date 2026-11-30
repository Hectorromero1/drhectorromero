/**
 * Signos de apertura (¿ ¡) fuera de lo que sale hacia la paciente.
 *
 * El estilo del consultorio es solo el signo de cierre ("Cómo le ayudo?",
 * "Listo!"). El prompt lo prohíbe, pero el modelo a veces los mete igual, y
 * a medias: unas preguntas con ¿ y otras sin, o combinados raros como "¿¡" o
 * un "¡" que abre una pregunta. Es una regla mecánica (E128 de errores-bot):
 * un regex la cumple siempre, el prompt solo casi siempre. Se quita aquí,
 * antes de guardar el historial, para que el modelo tampoco los vea en sus
 * propios mensajes anteriores y los copie.
 */
export function quitarSignosDeApertura(texto: string): string {
  if (!/[¿¡]/.test(texto)) return texto;
  return texto
    .replace(/[¿¡]+/g, '')
    // Lo que quedaba con espacio antes del signo ("Hola, ¿cómo" → "Hola, cómo")
    // ya está bien; solo se limpian los dobles espacios que deja un signo suelto.
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+/gm, '');
}
