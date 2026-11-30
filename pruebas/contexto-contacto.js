/**
 * La paciente que regresa (hallazgo de la auditoría del 30-nov-2026): el bot
 * la re-interrogaba por datos que ya había dado y no le volvía a avisar a
 * Alexandra. Sin red ni base: se prueban las decisiones puras de
 * src/services/contexto-contacto.ts y src/puntuacion-guard.ts.
 *
 *   npm run test:contexto
 */

const {
  estabaEscalada,
  debeReEscalarAlRegresar,
  armarBloqueDelContacto,
  HORAS_PARA_REGRESO,
} = require('../dist/services/contexto-contacto');
const { quitarSignosDeApertura } = require('../dist/puntuacion-guard');

let fallos = 0;
function check(nombre, real, esperado) {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) fallos++;
  console.log(`${ok ? '✅' : '❌'} ${nombre}${ok ? '' : `\n     esperado ${JSON.stringify(esperado)}\n     salió    ${JSON.stringify(real)}`}`);
}

const CAMPOS = [
  { id: 'f-nombre', name: 'Nombre completo (paciente)' },
  { id: 'f-proc', name: 'Procedimiento de interés' },
  { id: 'f-temp', name: 'Temperatura' },
  { id: 'f-edad', name: 'Edad' },
  { id: 'f-ciudad', name: 'Domicilio' },
  { id: 'f-correo', name: 'Correo electrónico (paciente)' },
];
const contacto = (campos = {}, tags = []) => ({
  id: 'c1', firstName: '', lastName: '', phone: '',
  tags,
  customFields: Object.entries(campos).map(([id, value]) => ({ id, value })),
});
const notaBot = { body: '[ESCALACIÓN AUTOMÁTICA] El bot identificó...', userId: null, dateAdded: '2026-11-02T10:00:00Z' };
const notaEquipo = { body: 'Le marqué, quedó de confirmar   la próxima semana', userId: 'u1', dateAdded: '2026-11-03T10:00:00Z' };

console.log('\n¿Ya estaba escalada?\n');
check('con el tag', estabaEscalada(contacto({}, ['requiere_humano']), [], 'requiere_humano'), true);
check('sin tag pero con nota de escalación del bot (Alexandra quitó el tag)', estabaEscalada(contacto(), [notaBot], 'requiere_humano'), true);
check('nota de re-escalación también cuenta', estabaEscalada(contacto(), [{ body: '[RE-ESCALACIÓN] ...' }], 'requiere_humano'), true);
check('contacto nuevo', estabaEscalada(contacto(), [notaEquipo], 'requiere_humano'), false);

console.log('\n¿Hay que volver a avisarle a Alexandra?\n');
const AHORA = Date.parse('2026-11-30T18:00:00Z');
const hace = (h) => AHORA - h * 3600_000;
check('escalada y regresa 3 días después: sí', debeReEscalarAlRegresar(true, hace(72), AHORA), true);
check(`escalada y escribe "gracias" a los 10 min: no`, debeReEscalarAlRegresar(true, hace(0.2), AHORA), false);
check(`justo en ${HORAS_PARA_REGRESO}h: sí`, debeReEscalarAlRegresar(true, hace(HORAS_PARA_REGRESO), AHORA), true);
check('escalada sin historial en la base: sí', debeReEscalarAlRegresar(true, null, AHORA), true);
check('nunca escalada: no, aunque regrese', debeReEscalarAlRegresar(false, hace(500), AHORA), false);

console.log('\nEl bloque que ve el modelo\n');
check('contacto nuevo sin nada: no se manda bloque',
  armarBloqueDelContacto({ contacto: contacto(), notas: [], campos: CAMPOS, yaEscalada: false, reAvisadoEnEsteTurno: false }), null);
const b1 = armarBloqueDelContacto({
  contacto: contacto({ 'f-nombre': 'Sofía Ramírez', 'f-edad': '41', 'f-ciudad': 'Saltillo', 'f-temp': 'caliente' }),
  notas: [notaBot, notaEquipo], campos: CAMPOS, yaEscalada: true, reAvisadoEnEsteTurno: true,
});
check('trae los datos ya capturados', ['Sofía Ramírez', 'Edad: 41', 'Domicilio: Saltillo'].every((t) => b1.includes(t)), true);
check('no trae la temperatura (es interna)', b1.includes('caliente'), false);
check('trae la nota del equipo, no la del bot', b1.includes('quedó de confirmar la próxima semana') && !b1.includes('[ESCALACIÓN'), true);
check('le dice que ya se avisó en este turno', b1.includes('YA le volvió a avisar'), true);
const b2 = armarBloqueDelContacto({ contacto: contacto({ 'f-proc': 'Aumento de busto' }), notas: [], campos: CAMPOS, yaEscalada: true, reAvisadoEnEsteTurno: false });
check('escalada sin aviso en este turno: no la califica desde cero', b2.includes('No la califiques de nuevo') && !b2.includes('YA le volvió'), true);
check('un campo vacío no sale', armarBloqueDelContacto({ contacto: contacto({ 'f-nombre': '  ' }), notas: [], campos: CAMPOS, yaEscalada: false, reAvisadoEnEsteTurno: false }), null);
const b3 = armarBloqueDelContacto({ contacto: { ...contacto({ 'f-nombre': 'Ana' }), email: 'ana@ejemplo.com' }, notas: [], campos: CAMPOS, yaEscalada: false, reAvisadoEnEsteTurno: false });
check('el correo del contacto cuenta si el campo está vacío', b3.includes('ana@ejemplo.com'), true);

console.log('\nSignos de apertura (solo el de cierre)\n');
check('pregunta con ¿', quitarSignosDeApertura('Hola, ¿cómo le ayudo?'), 'Hola, cómo le ayudo?');
check('combinado raro ¿¡', quitarSignosDeApertura('¿¡Qué gusto!? Cuénteme'), 'Qué gusto!? Cuénteme');
check('¡ al inicio de línea', quitarSignosDeApertura('Listo.\n¡Gracias por escribir!'), 'Listo.\nGracias por escribir!');
check('sin signos no cambia', quitarSignosDeApertura('Cómo le ayudo?'), 'Cómo le ayudo?');

console.log(fallos === 0 ? '\nTodo bien.' : `\n${fallos} fallas.`);
process.exit(fallos === 0 ? 0 : 1);
