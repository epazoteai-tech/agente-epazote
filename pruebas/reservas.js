/**
 * Prueba de la validación de solicitudes de reserva (bloque `reservations:`).
 * Lógica pura, sin red ni base de datos.
 *
 *   npm run test:reservas
 *
 * Cubre: horario por día (incluido cierre a medianoche), margen de última
 * reserva, día cerrado, fecha pasada, fecha inexistente, grupo grande, turno
 * inferido por la hora y el formato del resumen de la notificación.
 */
const path = require('path');
const { validarReserva, mensajeDeOrigen, quitarConfirmacionDeMesa, quitarMandarAWhatsApp, diceQueRegistro, fechaLarga, pideMenu, asegurarMenu, quitarCalificativos } = require(path.join(__dirname, '..', 'dist', 'services', 'reservas.js'));

const CFG = {
  timezone: 'America/Monterrey',
  notify_tag: 'reserva-solicitada',
  grupo_grande_desde: 8,
  ultima_reserva_antes_de_cierre_min: 60,
  horario: {
    lunes: ['08:00-23:00'], martes: ['08:00-23:00'], miercoles: ['08:00-23:00'], jueves: ['08:00-23:00'],
    viernes: ['08:00-24:00'], sabado: ['08:00-24:00'], domingo: ['08:00-20:00'],
  },
  turnos: [
    { nombre: 'desayuno', desde: '08:00', hasta: '14:00' },
    { nombre: 'comida', desde: '14:00', hasta: '18:00' },
    { nombre: 'cena', desde: '18:00', hasta: '24:00' },
  ],
  fields: {},
};

// "Ahora" fijo: viernes 25 sep 2026, 10:00 am en Saltillo (UTC-6).
const AHORA = Date.parse('2026-09-25T16:00:00Z');
const base = { nombre: 'Juan Pérez', personas: 4 };

const casos = [
  // [fecha, hora, extra, esperado (true | código de error), descripción]
  ['2026-09-26', '20:30', { ocasion: 'cumpleaños' }, true, 'sábado 8:30 pm, cena con ocasión'],
  ['2026-09-26', '09:00', {}, true, 'sábado 9 am, desayuno'],
  ['2026-09-26', '23:00', {}, true, 'sábado 11 pm, justo en el margen (cierra 24:00)'],
  ['2026-09-26', '23:30', {}, 'fuera_de_horario', 'sábado 11:30 pm, dentro del margen de cierre'],
  ['2026-09-28', '22:30', {}, 'fuera_de_horario', 'lunes 10:30 pm, cierra 23:00 y margen 60'],
  ['2026-09-27', '19:30', {}, 'fuera_de_horario', 'domingo 7:30 pm, cierra 20:00'],
  ['2026-09-27', '07:30', {}, 'fuera_de_horario', 'domingo 7:30 am, antes de abrir'],
  ['2026-09-25', '09:00', {}, 'fecha_pasada', 'hoy 9 am, ya pasó'],
  ['2026-09-25', '14:00', {}, true, 'hoy 2 pm, comida'],
  ['2026-02-30', '14:00', {}, 'fecha_invalida', 'fecha que no existe'],
  ['2026-09-26', '25:00', {}, 'hora_invalida', 'hora que no existe'],
  ['2026-09-26', '14:00', { personas: 8 }, 'grupo_grande', '8 personas, umbral'],
  ['2026-09-26', '14:00', { personas: 7 }, true, '7 personas, abajo del umbral'],
  ['2026-09-26', '14:00', { personas: 0 }, 'personas_invalidas', '0 personas'],
  ['2026-09-26', '14:00', { nombre: '  ' }, 'falta_nombre', 'sin nombre'],
];

let fallas = 0;
for (const [fecha, hora, extra, esperado, desc] of casos) {
  const r = validarReserva({ ...base, fecha, hora, ...extra }, CFG, AHORA);
  const obtenido = r.ok ? true : r.error;
  const ok = obtenido === esperado;
  if (!ok) fallas++;
  console.log(`${ok ? '✅' : '❌'} ${desc} → ${obtenido}${r.ok ? ` | ${r.resumen}` : ''}`);
}

// Fechas especiales (18/12/2026): mandan sobre el horario de su día.
{
  const CFG_E = { ...CFG, horarios_especiales: { '2026-12-24': ['08:00-15:00'], '2026-12-25': [], '2026-12-31': ['08:00-15:00'], '2027-01-01': [] } };
  const AHORA_E = Date.parse('2026-12-18T18:00:00Z'); // viernes 18 dic, 12:00 pm en Saltillo
  for (const [fecha, hora, esperado, desc] of [
    ['2026-12-24', '13:00', true, '24 dic 1 pm entra'],
    ['2026-12-24', '14:00', true, '24 dic 2 pm, última'],
    ['2026-12-24', '14:30', 'fuera_de_horario', '24 dic 2:30 pm ya no'],
    ['2026-12-24', '19:00', 'fuera_de_horario', '24 dic 7 pm ya no (jueves normal sí entraría)'],
    ['2026-12-25', '10:00', 'fuera_de_horario', '25 dic cerrado'],
    ['2026-12-31', '20:00', 'fuera_de_horario', '31 dic en la noche no'],
    ['2026-12-31', '09:00', true, '31 dic 9 am entra'],
    ['2027-01-01', '10:00', 'fuera_de_horario', '1 ene cerrado'],
    ['2026-12-26', '21:00', true, 'sáb 26 horario normal'],
    ['2027-01-02', '23:00', true, 'sáb 2 ene horario normal hasta medianoche'],
    ['2026-12-23', '21:00', true, 'mié 23 horario normal'],
  ]) {
    const r = validarReserva({ ...base, fecha, hora }, CFG_E, AHORA_E);
    const obtenido = r.ok ? true : r.error;
    const ok = obtenido === esperado;
    if (!ok) fallas++;
    console.log(`${ok ? '✅' : '❌'} especial: ${desc} → ${obtenido}${r.ok ? '' : ' | ' + r.message.slice(0, 90)}`);
  }
  // Sin horarios_especiales (yaml viejo) se porta igual que antes
  const r0 = validarReserva({ ...base, fecha: '2026-12-24', hora: '19:00' }, CFG, AHORA_E);
  if (!r0.ok) fallas++;
  console.log(`${r0.ok ? '✅' : '❌'} sin horarios_especiales: 24 dic 7 pm entra como jueves normal`);
}

// Formato exacto del resumen para el merge field de la notificación.
const r = validarReserva({ ...base, fecha: '2026-09-26', hora: '20:30', ocasion: 'cumpleaños' }, CFG, AHORA);
const esperadoResumen = 'Juan Pérez · 4 personas · sáb 26 sep · 8:30 pm · cena · cumpleaños';
const okRes = r.ok && r.resumen === esperadoResumen;
if (!okRes) fallas++;
console.log(`${okRes ? '✅' : '❌'} resumen exacto → "${r.ok ? r.resumen : r.error}"`);

// Fecha larga para la plantilla de recordatorio (sin la ISO entre paréntesis)
for (const [f, esperado] of [['2026-10-03', 'sábado 3 de octubre'], ['2026-12-31', 'jueves 31 de diciembre'], ['2027-01-01', 'viernes 1 de enero']]) {
  const ok = fechaLarga(f) === esperado;
  if (!ok) fallas++;
  console.log(`${ok ? '✅' : '❌'} fecha larga: ${f} → "${fechaLarga(f)}"`);
}

const check = (n, ok, extra = '') => { if (!ok) fallas++; console.log(`${ok ? '✅' : '❌'} ${n}${ok ? '' : ' → ' + extra}`); };
// Menú en PDF: caso real del 05/10/2026 (anuncio + "Menú" y el bot no lo mandó)
const MENUS = [{ nombre: 'Desayunos', url: 'https://x/menu/desayunos.pdf' }, { nombre: 'Comidas y cenas', url: 'https://x/menu/comidas-y-cenas.pdf' }];
const caso = '*Headline:* Reserva Tu Mesa\n*Source URL:* https://fb.me/7moX9t70T\n\nHola! Vi el video del machacado epazote y quisiera reservar una mesa\nMenú';
const r1 = asegurarMenu(caso, 'Hola! Soy la asistente digital de Epazote. Claro, el machacado! Para qué día te dejo la mesa?', MENUS);
check('pidió "Menú" y no venía la liga: se agrega al final', r1.agregado && r1.text.startsWith('Hola! Soy la asistente') && r1.text.includes('desayunos.pdf') && r1.text.includes('comidas-y-cenas.pdf'), r1.text);
check('si la respuesta ya trae la liga, no se duplica', asegurarMenu('me pasas el menu?', 'Claro: https://x/menu/desayunos.pdf', MENUS).agregado === false);
check('si no pidió el menú, no se toca', asegurarMenu('mesa para 4 el sábado', 'A nombre de quién?', MENUS).agregado === false);
check('"la carta" cuenta', pideMenu('me mandas la carta?'));
check('"tienen menú infantil?" es pregunta, no petición del PDF', pideMenu('tienen menú infantil?') === false);
check('"me pasas el menú infantil" sí lo pide', pideMenu('me pasas el menú infantil?'));

// Calificativos reales del 04 y 05/10/2026
for (const [ent, esp] of [
  ['Hola, qué gusto saludarte! Soy la asistente digital de Epazote. Claro, el machacado es de los favoritos en los desayunos!', 'Hola, qué gusto saludarte! Soy la asistente digital de Epazote. Claro, el machacado!'],
  ['Claro, el machacado es una delicia!', 'Claro, el machacado!'],
  ['Claro, el cabrito con mole blanco es de lo mejor de la carta nueva.', 'Claro, el cabrito con mole blanco.'],
  ['El *Cabrito prensado* es de los platos que más enamoran: cocinado lento con xoconostles.', 'El *Cabrito prensado*: cocinado lento con xoconostles.'],
  ['El *Cabrito prensado*, cocinado lento en salsa de xoconostles con mole blanco artesanal.', null],
  ['Los desayunos fuertes van de $179 a $354.', null],
  // 27/10/2026
  ['El *Machacado Epazote* salseado en sartén de hierro con salsa roja tatemada, uno de los favoritos para desayunar. El menú de desayunos se sirve hasta las 2:00 pm.', 'El *Machacado Epazote* salseado en sartén de hierro con salsa roja tatemada. El menú de desayunos se sirve hasta las 2:00 pm.'],
  ['Tenemos el *Ceviche de pescado*, robalo fresco en leche de tigre. El menú nuevo está buenísimo.\n\nPara qué día lo estás pensando?', 'Tenemos el *Ceviche de pescado*, robalo fresco en leche de tigre.\n\nPara qué día lo estás pensando?'],
  ['El menú de desayunos se sirve hasta las 2:00 pm.', null],
  // 09/12/2026: "está muy bueno" se colaba.
  ['Para desayunar, el *Machacado Epazote* está muy bueno: salseado en sartén de hierro ($289).', 'Para desayunar, el *Machacado Epazote*: salseado en sartén de hierro ($289).'],
  ['Qué gusto, que lo disfruten mucho! 😊', null],
]) {
  const o = quitarCalificativos(ent).text;
  check('calificativo: ' + ent.slice(0, 48), o === (esp ?? ent), o);
}
// "Nos vemos el domingo" a una mesa que nadie ha confirmado (05/10/2026)
check('"Nos vemos el domingo!" se quita', quitarConfirmacionDeMesa('Nos vemos el domingo! 😊').quitadas.length === 1);
check('"Si se animan, nos vemos pronto" no se toca', quitarConfirmacionDeMesa('Si se animan, nos vemos pronto 😊').quitadas.length === 0);

// 18/12/2026: la red con el estado real de la mesa (ContextoDeMesa)
const SIN = { confirmada: false, pendiente: false }, PEND = { confirmada: false, pendiente: true }, CONF = { confirmada: true, pendiente: false };
check('"Los visito en breve" → "Te esperamos" sin mesa no se toca', quitarConfirmacionDeMesa('Qué gusto! Te esperamos 😊', SIN).quitadas.length === 0);
check('"Te esperamos" con solicitud sin confirmar sí se quita', quitarConfirmacionDeMesa('Qué gusto! Te esperamos 😊', PEND).quitadas.length === 1);
check('"Nos vemos" con la mesa ya confirmada no se toca', quitarConfirmacionDeMesa('Ya casi llegan, nos vemos en un rato 🙌', CONF).quitadas.length === 0);
check('"ya está confirmada" con la mesa confirmada de verdad no se toca', quitarConfirmacionDeMesa('La reserva ya está confirmada por el equipo! Que lo disfruten', CONF).quitadas.length === 0);
check('con la mesa confirmada, "sí hay lugar el domingo" sí se quita', quitarConfirmacionDeMesa('Sí hay lugar el domingo también.', CONF).quitadas.length === 1);
check('sin contexto se porta como antes (estricto)', quitarConfirmacionDeMesa('Tu mesa está confirmada. Te esperamos.').quitadas.length === 2);
check('sin mesa, "tu mesa está confirmada" se quita', quitarConfirmacionDeMesa('Tu mesa está confirmada.', SIN).quitadas.length === 1);
// 18/12/2026: en WhatsApp no se manda a escribir por WhatsApp
{
  const w = quitarMandarAWhatsApp('Claro! Mónica les arma todo a la medida.\n\nEscríbele por WhatsApp al 844 138 6411 (wa.me/528441386411) y ella les da todos los informes. 🎄');
  check('quita "escríbele por WhatsApp al 844…" con la liga entera', w.quitadas.length === 1 && w.text === 'Claro! Mónica les arma todo a la medida.', w.text);
  check('no toca las ligas del menú', quitarMandarAWhatsApp('Aquí el menú: https://epazote.sellerstudio.mx/menu/desayunos.pdf Tienes otra duda?').quitadas.length === 0);
}

// Origen de campaña: primer mensaje del contacto en la sesión actual.
const h = (role, content, ts) => ({ role, content, ts });
const origenes = [
  [[h('user', 'Hola, vengo del video del cabrito', '2026-09-25T10:00:00Z'), h('assistant', 'Hola!', '2026-09-25T10:00:30Z'),
    h('user', 'para 4 el sábado', '2026-09-25T15:00:00Z')], 'Hola, vengo del video del cabrito', 'reserva horas después, conserva el precargado'],
  [[h('user', 'hola, info', '2026-09-01T10:00:00Z'), h('assistant', 'Hola!', '2026-09-01T10:00:30Z'),
    h('user', 'Vi lo del machacado', '2026-09-25T10:00:00Z')], 'Vi lo del machacado', 'contacto que regresa semanas después, toma la sesión nueva'],
  [[h('assistant', 'seguimiento', '2026-09-25T09:00:00Z'), h('user', 'si, quiero reservar', '2026-09-25T09:05:00Z')], 'si, quiero reservar', 'sesión abierta por el bot'],
  [[], '', 'sin historial'],
];
for (const [hist, esperado, desc] of origenes) {
  const o = mensajeDeOrigen(hist);
  const ok = o === esperado;
  if (!ok) fallas++;
  console.log(`${ok ? '✅' : '❌'} origen: ${desc} → "${o}"`);
}

// Red contra confirmar la mesa: [texto, texto esperado a la salida]
const R = 'Eso te lo confirma el equipo en un momento por aquí mismo.';
const confirmaciones = [
  // NO tocar: el guion de cierre, preguntas y respuestas honestas
  ['Listo, Juan, ya registré tu solicitud: *mesa para 4 el sábado a las 9:00 pm*. En un momento el equipo te confirma por aquí mismo 🙌', null],
  ['A qué hora los esperamos, temprano tipo 8:30 o más tarde?', null],
  ['Eso te lo confirma el equipo en un momento por aquí, ellos ven la disponibilidad en tiempo real 😊', null],
  ['Puedes llegar sin reserva, con gusto te recibimos. La reserva nada más te asegura la mesa.', null],
  ['Tenemos actividades para niños los fines de semana, pinta caritas y juegos.', null],
  ['Qué gusto, que lo disfruten mucho! 😊', null],
  ['Ya le avisé al equipo para que la liberen. Cuando quieran venir, aquí los esperamos con gusto 😊', null],
  ['Va, sin presión. Si se animan otro día, los esperamos.', null],
  // SÍ quitar
  ['Listo! Tu mesa está confirmada para el sábado a las 9 ✅ Te esperamos.', `Listo! ${R}`],
  ['Sí hay lugar el sábado a las 9, a nombre de quién la registro?', `${R} A nombre de quién la registro?`],
  ['Perfecto, las 2:00 pm está disponible. Celebran algo?', `${R} Celebran algo?`],
  ['Claro! Tenemos mesa el domingo. Para cuántas personas?', `Claro! ${R} Para cuántas personas?`],
];
for (const [t, esperado] of confirmaciones) {
  const o = quitarConfirmacionDeMesa(t).text;
  const ok = o === (esperado ?? t);
  if (!ok) fallas++;
  console.log(`${ok ? '✅' : '❌'} confirmación: "${t.slice(0, 45)}…" → "${o}"`);
}
for (const [t, esperado] of [['Listo, ya registré tu solicitud', true], ['Tu solicitud quedó registrada', true], ['Te registro la reserva a nombre de Juan?', false]]) {
  const ok = diceQueRegistro(t) === esperado;
  if (!ok) fallas++;
  console.log(`${ok ? '✅' : '❌'} dice que registró: "${t}" → ${diceQueRegistro(t)}`);
}

console.log(fallas ? `\n${fallas} FALLA(S)` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
