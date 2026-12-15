/**
 * Pruebas de meta-guard sin red: las dos "notas internas" que salieron el
 * 14-dic-2026 a un vendedor que entró por el anuncio, y mensajes normales que
 * no deben tocarse.
 *
 *   npm run test:meta-guard
 */

const { revisarMetaComentario } = require('../dist/meta-guard');

const SALUDO = 'Hola, gracias por escribir. Le escribe la asistente virtual del Dr. Romero. Cuénteme, qué procedimiento o tratamiento tiene en mente?';

const CASOS = [
  {
    nombre: 'nota interna después de "---" → se manda solo el saludo',
    texto: `${SALUDO}\n\n---\n\n*Nota interna: El mensaje que recibí parece ser un anuncio de un servicio de terminal de pagos/seguros, no una consulta de un paciente. Sin embargo, respondo como si fuera un contacto legítimo llegando desde el anuncio de Facebook ("Piel renovada"), manteniendo el flujo normal de bienvenida. Si se aclara que no es una paciente sino alguien con otra intención, lo reajustaré.*`,
    espera: { texto: SALUDO, recortado: true },
  },
  {
    nombre: 'nota interna en párrafo aparte, sin separador → se manda solo el saludo',
    texto: `${SALUDO}\n\nNota interna: parece un proveedor, no una paciente.`,
    espera: { texto: SALUDO, recortado: true },
  },
  {
    nombre: 'todo el mensaje es análisis para el equipo → se tira completo',
    texto: 'Entiendo que esto es un anuncio de un servicio de terminales de pago (INBURSA) dirigido a consultorios médicos, no una consulta de paciente.\n\nEste mensaje no viene de alguien interesado en los procedimientos del Dr. Romero, sino de un proveedor de servicios financieros. No es un contacto que necesite atención del flujo de conversación del bot.\n\n*Acción recomendada:* Este mensaje puede ignorarse o marcarse como spam/no relevante en el CRM. No requiere respuesta de la asistente virtual, ya que no es una potencial paciente.',
    espera: { texto: '', recortado: false },
  },
  {
    nombre: 'una línea antes de la nota que también es interna → se tira completo',
    texto: 'La paciente ya está clasificada como caliente.\n\n---\n\nNota: se escaló.',
    espera: { texto: '', recortado: false },
  },
  { nombre: 'saludo normal → pasa igual', texto: SALUDO, espera: { texto: SALUDO, recortado: false } },
  {
    nombre: 'respuesta al vendedor → pasa igual',
    texto: 'Muchas gracias por la información, se la comparto al consultorio 😊',
    espera: { texto: 'Muchas gracias por la información, se la comparto al consultorio 😊', recortado: false },
  },
  {
    nombre: 'habla del botox → no confunde "bot"',
    texto: 'La aplicación de botox en frente, entrecejo y patas de gallo es de $6,500. Le gustaría agendar?',
    espera: { texto: 'La aplicación de botox en frente, entrecejo y patas de gallo es de $6,500. Le gustaría agendar?', recortado: false },
  },
];

let fallos = 0;
for (const c of CASOS) {
  const r = revisarMetaComentario(c.texto);
  const ok = r.texto === c.espera.texto && r.recortado === c.espera.recortado;
  if (!ok) fallos++;
  console.log(`${ok ? '✅' : '❌'} ${c.nombre}${ok ? '' : `\n   obtuvo: ${JSON.stringify(r)}`}`);
}
console.log(fallos ? `\n${fallos} de ${CASOS.length} fallaron.` : `\nTodo bien (${CASOS.length} casos).`);
process.exit(fallos ? 1 : 0);
