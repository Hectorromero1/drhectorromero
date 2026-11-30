/**
 * Lo que el bot ya sabe de la paciente, leído de su ficha en GHL.
 *
 * Por qué existe: el modelo solo ve los últimos 20 mensajes del historial, y
 * una paciente que regresa días después (o que ya había escrito en otra
 * conversación) llegaba a un bot que no recordaba nada: le volvía a pedir
 * nombre, edad y ciudad que ya estaban guardados en sus campos, y la volvía a
 * calificar desde cero aunque ya se la hubiera pasado a Alexandra. La ficha de
 * GHL es la fuente de verdad: lo que el bot guardó con actualizar_campo, el
 * tag de escalación y las notas que escribe el equipo.
 *
 * Lo determinista (si ya estaba escalada y si hay que volver a avisar) se
 * decide aquí, en código. El modelo solo recibe el resultado.
 */

import type { ContactoGhl, NotaGhl } from './ghl';

/** Horas sin mensajes a partir de las cuales una paciente escalada "regresa". */
export const HORAS_PARA_REGRESO = 12;

const PREFIJOS_NOTA_ESCALACION = ['[ESCALACIÓN', '[RE-ESCALACIÓN'];

/** Campos que no son datos de la paciente sino clasificación interna. */
const CAMPOS_INTERNOS = new Set(['Temperatura']);

export interface CampoConfigurado {
  id: string;
  name: string;
}

export function valorDeCampo(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(valorDeCampo).filter(Boolean).join(', ');
  return String(v).replace(/\s+/g, ' ').trim();
}

/** Ya se le había pasado a Alexandra: tiene el tag o una nota de escalación del bot. */
export function estabaEscalada(
  contacto: Pick<ContactoGhl, 'tags'> | null,
  notas: NotaGhl[],
  tagEscalacion: string
): boolean {
  if (contacto?.tags?.includes(tagEscalacion)) return true;
  return notas.some((n) => PREFIJOS_NOTA_ESCALACION.some((p) => (n.body ?? '').trim().startsWith(p)));
}

/**
 * Hay que volver a avisarle a Alexandra: ya estaba escalada y escribe después
 * de una pausa larga (o no hay historial en la base para medirla). Dentro de
 * la misma sentada no: un "gracias" justo después de escalar no es un regreso.
 */
export function debeReEscalarAlRegresar(
  yaEscalada: boolean,
  ultimoMensajeMs: number | null,
  ahoraMs: number = Date.now(),
  horas: number = HORAS_PARA_REGRESO
): boolean {
  if (!yaEscalada) return false;
  if (ultimoMensajeMs === null || Number.isNaN(ultimoMensajeMs)) return true;
  return ahoraMs - ultimoMensajeMs >= horas * 60 * 60 * 1000;
}

/**
 * Arma el bloque <datos_del_contacto> para el system prompt. Devuelve null si
 * no hay nada que decir (contacto nuevo sin datos), para no gastar tokens.
 */
export function armarBloqueDelContacto(args: {
  contacto: ContactoGhl | null;
  notas: NotaGhl[];
  campos: CampoConfigurado[];
  yaEscalada: boolean;
  reAvisadoEnEsteTurno: boolean;
}): string | null {
  const { contacto, notas, campos, yaEscalada, reAvisadoEnEsteTurno } = args;
  const valores = new Map<string, string>();
  for (const f of contacto?.customFields ?? []) {
    const v = valorDeCampo(f.value);
    if (f.id && v) valores.set(f.id, v);
  }

  const lineas: string[] = [];
  for (const c of campos) {
    if (CAMPOS_INTERNOS.has(c.name)) continue;
    const v = valores.get(c.id);
    if (v) lineas.push(`- ${c.name}: ${v.slice(0, 200)}`);
  }
  const tieneCorreoEnCampo = lineas.some((l) => /correo/i.test(l));
  const email = valorDeCampo(contacto?.email);
  if (email && !tieneCorreoEnCampo) lineas.push(`- Correo electrónico (paciente): ${email}`);

  // Solo las notas que escribió una persona del equipo; las del bot ya se
  // resumen en "ya se había pasado con Alexandra".
  const notasEquipo = notas
    .filter((n) => n.userId && valorDeCampo(n.body))
    .sort((a, b) => (b.dateAdded ?? '').localeCompare(a.dateAdded ?? ''))
    .slice(0, 3)
    .map((n) => `- ${(n.dateAdded ?? '').slice(0, 10)}: ${valorDeCampo(n.body).slice(0, 300)}`);

  if (lineas.length === 0 && notasEquipo.length === 0 && !yaEscalada) return null;

  let out =
    `<datos_del_contacto>\n` +
    `Esto ya está en la ficha de este contacto en GHL (lo dio antes, en esta conversación o en una anterior). ` +
    `Cuenta como capturado: no se lo vuelvas a pedir ni a confirmar.\n`;
  if (lineas.length) out += `${lineas.join('\n')}\n`;
  if (notasEquipo.length) out += `Notas que dejó el equipo:\n${notasEquipo.join('\n')}\n`;
  if (yaEscalada) {
    out += reAvisadoEnEsteTurno
      ? `Ya se había pasado con Alexandra antes, y el sistema YA le volvió a avisar en este turno que la paciente regresó. ` +
        `Contesta lo que pregunta y dile que Alexandra la contacta desde otro número, con el plazo que corresponda.\n`
      : `Ya se había pasado con Alexandra antes. No la califiques de nuevo desde cero.\n`;
  }
  out += `</datos_del_contacto>`;
  return out;
}
