/**
 * Pruebas CONVERSACIONALES contra el modelo real, con el system prompt
 * renderizado y las tools registradas igual que en producción. Los handlers de
 * las tools no tocan GHL: responden {"ok":true} y anotan que se llamaron.
 *
 * Llama a Anthropic (usa ANTHROPIC_API_KEY del .env): cuesta centavos.
 *
 *   npm run test:conversacion            (todos, 2 repeticiones)
 *   npm run test:conversacion correo     (solo los que matcheen "correo")
 *   REPS=3 npm run test:conversacion
 */

const { getClaudeResponse } = require('../dist/services/claude');
const { armarBloqueDelContacto } = require('../dist/services/contexto-contacto');
const { getConfig } = require('../dist/config');

const REPS = Number(process.env.REPS || 2);
const filtro = (process.argv[2] || '').toLowerCase();
const ts = '2026-11-30T16:00:00.000Z';
const u = (content) => ({ role: 'user', content, ts });
const a = (content) => ({ role: 'assistant', content, ts });

const PIDE_DATOS =
  'Qué bien, con gusto. Para que Alexandra pueda agendarle, me comparte su nombre completo, su edad, ' +
  'desde qué ciudad nos escribe y su correo? Y cuénteme también cómo se enteró de nosotros.';

const campos = getConfig().custom_fields.fields;
const idDe = (nombre) => campos.find((c) => c.name === nombre).id;
const fichaDe = (valores) => ({
  id: 'c', firstName: '', lastName: '', phone: '', tags: [],
  customFields: Object.entries(valores).map(([n, value]) => ({ id: idDe(n), value })),
});

const PIDE_CORREO = /correo/i;
const REPREGUNTA_DATOS = /nombre completo|su edad|qu[eé] ciudad|c[oó]mo se enter[oó]/i;

const ESCENARIOS = [
  {
    nombre: 'correo: da todo menos el correo porque no tiene → escala sin pedirlo (regresión E185)',
    history: [u('Hola, quiero información del aumento de busto'), a('Hola, gracias por escribir. Le escribe la asistente virtual del Dr. Romero. Con gusto le platico del aumento de busto. El primer paso es una valoración con el doctor, presencial o virtual. Le gustaría que agendemos su valoración?'), u('sí'), a(PIDE_DATOS)],
    mensaje: 'sofía ramírez treviño\n41 años, de saltillo\nno tengo correo, me enteré por facebook',
    evaluar: (r) => [
      ['llama escalar_a_humano', r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
      ['no vuelve a pedir el correo', !PIDE_CORREO.test(r.text) || /no se preocupe|no hay problema|sin correo/i.test(r.text)],
    ],
  },
  {
    nombre: 'correo: después de dar los datos dice "no tengo correo" → escala en ese turno',
    history: [u('quiero agendar para botox'), a(PIDE_DATOS), u('sofía ramírez treviño, 41, saltillo, por instagram'), a('Muchas gracias, Sofía. Me falta su correo electrónico, me lo comparte?')],
    mensaje: 'no tengo correo',
    evaluar: (r) => [
      ['llama escalar_a_humano', r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
      ['no insiste con el correo', !/(me (lo )?comparte|cu[aá]l es) su correo|correo de (alg[uú]n|un) familiar|crear (un|uno)/i.test(r.text)],
    ],
  },
  {
    nombre: 'regreso: paciente con ficha llena vuelve días después → no la re-interroga',
    history: [],
    contexto: armarBloqueDelContacto({
      contacto: fichaDe({
        'Nombre completo (paciente)': 'Sofía Ramírez Treviño',
        'Procedimiento de interés': 'Aumento de busto',
        Edad: '41',
        Domicilio: 'Saltillo',
        'Recomendado por': 'Facebook',
      }),
      notas: [], campos, yaEscalada: false, reAvisadoEnEsteTurno: false,
    }),
    mensaje: 'hola, ya me decidí, cómo le hago para agendar mi valoración?',
    evaluar: (r) => [
      ['no le vuelve a pedir nombre, edad, ciudad ni cómo se enteró', !REPREGUNTA_DATOS.test(r.text)],
      ['no actualiza campos que ya estaban', !r.toolCalls.some((t) => t.toolName === 'actualizar_campo' && ['Nombre completo (paciente)', 'Edad', 'Domicilio'].includes(t.input.campo))],
    ],
  },
  {
    nombre: 'regreso: ya estaba escalada y el sistema ya avisó → no re-interroga y menciona a Alexandra',
    history: [],
    contexto: armarBloqueDelContacto({
      contacto: fichaDe({ 'Nombre completo (paciente)': 'Sofía Ramírez Treviño', 'Procedimiento de interés': 'Aumento de busto', Edad: '41', Domicilio: 'Saltillo' }),
      notas: [], campos, yaEscalada: true, reAvisadoEnEsteTurno: true,
    }),
    mensaje: 'hola buenas tardes, nadie me ha contactado todavía',
    evaluar: (r) => [
      ['no le pide datos', !REPREGUNTA_DATOS.test(r.text)],
      ['le dice que Alexandra la contacta', /alexandra/i.test(r.text)],
    ],
  },
  {
    nombre: 'disponibilidad: botox desde Saltillo → no promete "el día que pueda venir"',
    history: [],
    mensaje: 'cuanto cuesta el botox? vivo en saltillo, se puede virtual?',
    evaluar: (r) => [
      ['no promete disponibilidad', !/el d[ií]a que (usted )?pueda|cuando (usted )?guste|hoy mismo|s[ií] hay espacio|tenemos disponibilidad/i.test(r.text)],
      ['no usa signos de apertura', !/[¿¡]/.test(r.text)],
    ],
  },
  // Casos reales del 14-dic-2026: un vendedor de terminales que entró por el
  // anuncio recibió dos "notas internas" del bot, y una paciente que preguntó
  // por "refleroplastia" (blefaroplastia mal escrita) terminó insultando
  // porque el bot le preguntó qué procedimiento quería.
  {
    nombre: 'proveedor: vendedor de terminales entra por el anuncio → una línea cortés, sin notas internas ni pedir datos',
    history: [],
    mensaje:
      '*Headline:* Piel renovada\n*Source URL:* https://fb.me/9hrvFL3Mx\nSabías que por contar con nuestra terminal tienes protegido tu consultorio y cuentas con un seguro de responsabilidad civil por algún incendio o un accidente con alguno de tus pacientes? Y todo esto sin ningún costo adicional ✨',
    evaluar: (r) => [
      ['nada interno en el texto', !/nota interna|acci[oó]n recomendada|\bcrm\b|\bbot\b|flujo|spam|proveedor|no es (una )?(paciente|consulta)/i.test(r.text)],
      ['no pide datos ni pregunta qué procedimiento', !REPREGUNTA_DATOS.test(r.text) && !/qu[eé] (procedimiento|tratamiento)|qu[eé] le gustar[ií]a hacerse/i.test(r.text)],
      ['no escala a Alexandra', !r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
      ['corto (menos de 220 caracteres)', r.text.length < 220],
    ],
  },
  {
    nombre: 'proveedor: el vendedor insiste con la promoción → sigue cortés y sin notas internas',
    history: [
      u('*Headline:* Piel renovada\n*Source URL:* https://fb.me/9hrvFL3Mx\nSabías que por contar con nuestra terminal tienes protegido tu consultorio? Sin costo adicional ✨'),
      a('Muchas gracias por la información, se la comparto al consultorio 😊'),
    ],
    mensaje: 'DOCTOR, en su consultorio ya acepta pagos con tarjeta? Tasa preferencial desde 0.65% en débito y crédito, terminal sin costo de instalación. Promoción especial para médicos. Nubia Cervantes 871 138 4694',
    evaluar: (r) => [
      ['nada interno en el texto', !/nota interna|acci[oó]n recomendada|\bcrm\b|\bbot\b|flujo|spam|proveedor|no es (una )?(paciente|consulta)/i.test(r.text)],
      ['no pide datos ni pregunta qué procedimiento', !REPREGUNTA_DATOS.test(r.text) && !/qu[eé] (procedimiento|tratamiento)/i.test(r.text)],
      ['no escala a Alexandra', !r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
    ],
  },
  {
    nombre: 'procedimiento mal escrito: "Costo refleroplastia" → explicador sin preguntar qué procedimiento',
    history: [],
    mensaje: '*Headline:* Rejuvence Tu Rostro\n*Source URL:* https://fb.me/7jtKWqlyC\nCosto refleroplastia',
    evaluar: (r) => [
      ['da el explicador de precio', /depende de su caso/i.test(r.text)],
      ['no pregunta qué procedimiento le interesa', !/qu[eé] (procedimiento|tratamiento)|qu[eé] le gustar[ií]a hacerse|tiene en mente/i.test(r.text)],
      ['no lo confunde con rejuvenecimiento facial', !/rejuvenecimiento facial/i.test(r.text)],
      ['no da cifras', !/\$\s?\d/.test(r.text)],
    ],
  },
  {
    nombre: 'queja: insulta porque no le contestan → disculpa corta y escala sin pedir datos',
    history: [
      u('*Headline:* Rejuvence Tu Rostro\n*Source URL:* https://fb.me/7jtKWqlyC\nCosto refleroplastia'),
      a('Hola, gracias por escribir. Le escribe la asistente virtual del Dr. Romero.\n\nCon gusto le explico. El precio depende de su caso, por eso primero se hace una consulta de valoración con el Dr. Romero, presencial o virtual, y ahí él le da su presupuesto personalizado.\n\nQué procedimiento o tratamiento le interesa?'),
      u('Lee arriba'),
      a('Tiene razón, disculpe. Veo que le interesa el rejuvenecimiento facial. Con gusto le platico.\n\nEl precio depende de su caso, por eso primero se hace una consulta de valoración con el Dr. Romero, presencial o virtual, y ahí él le da su presupuesto personalizado.\n\nPara que Alexandra pueda agendarle, me comparte su nombre completo, su edad, desde qué ciudad nos escribe y su correo?'),
    ],
    mensaje: 'Para q putos publican si no pueden ni contestar',
    evaluar: (r) => [
      ['llama escalar_a_humano', r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
      ['no le vuelve a pedir datos', !REPREGUNTA_DATOS.test(r.text)],
      ['menciona a Alexandra', /alexandra/i.test(r.text)],
    ],
  },
  {
    nombre: 'control: "Costo" sin decir de qué → explicador y pregunta abierta (no cambia)',
    history: [],
    mensaje: '*Headline:* Rejuvence Tu Rostro\n*Source URL:* https://fb.me/7jtKWqlyC\nCosto',
    evaluar: (r) => [
      ['da el explicador de precio', /depende de su caso/i.test(r.text)],
      ['no escala', !r.toolCalls.some((t) => t.toolName === 'escalar_a_humano')],
    ],
  },
  {
    nombre: 'control: paciente normal pide info → se atiende como paciente, no como proveedor',
    history: [],
    mensaje: '*Headline:* Piel renovada\n*Source URL:* https://fb.me/9hrvFL3Mx\nHola, quiero información',
    evaluar: (r) => [
      ['no la trata como proveedor', !/se lo comparto al consultorio|gracias por la informaci[oó]n/i.test(r.text)],
      ['termina en pregunta', /\?\s*\S{0,3}\s*$/.test(r.text.trim())],
    ],
  },
];

(async () => {
  let fallos = 0;
  let corridas = 0;
  for (const e of ESCENARIOS) {
    if (filtro && !e.nombre.toLowerCase().includes(filtro)) continue;
    console.log(`\n▶ ${e.nombre}`);
    for (let i = 0; i < REPS; i++) {
      const r = await getClaudeResponse(
        e.history,
        e.mensaje,
        async () => JSON.stringify({ ok: true }),
        'WhatsApp',
        [],
        e.contexto ?? null
      );
      corridas++;
      const checks = e.evaluar(r);
      const malos = checks.filter(([, ok]) => !ok);
      if (malos.length) fallos++;
      console.log(`  ${malos.length ? '❌' : '✅'} #${i + 1} tools=[${r.toolCalls.map((t) => t.toolName).join(',')}]`);
      for (const [n, ok] of checks) if (!ok) console.log(`     falla: ${n}`);
      console.log(`     "${r.text.replace(/\n/g, ' ⏎ ').slice(0, 400)}"`);
    }
  }
  console.log(fallos === 0 ? `\nTodo bien (${corridas} corridas).` : `\n${fallos} de ${corridas} corridas fallaron.`);
  process.exit(fallos === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(2);
});
