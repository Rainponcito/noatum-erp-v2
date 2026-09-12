// Único punto de contacto con OpenAI. Solo lo importan rutas de app/api/**
// (server-side) para que la API key no llegue nunca al navegador.
//
// Usa fetch nativo, sin SDK de OpenAI — no hace falta la dependencia extra.

import sharp from 'sharp';

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
// gpt-4o anda bien con response_format json_object + temperature bajo;
// algunos modelos "reasoning" no lo soportan igual de estable.
const MODEL = 'gpt-4o';
const TIMEOUT_MS = 25000;
// visión/OCR de un PDF tarda más que una consulta de texto, timeout aparte
const DOCUMENT_TIMEOUT_MS = 45000;
// un picking ticket puede venir en un PDF con varios tickets adentro (varias
// páginas, cada una con su propia tabla) — tarda más que una guía de una sola página
const PICKING_TICKET_TIMEOUT_MS = 90000;

export function isAIConfigured() {
  return Boolean(process.env.OPENAI_API_KEY);
}

// código propio para que las rutas mapeen a status HTTP sin parsear el mensaje
export class AIServiceError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'AIServiceError';
    this.code = code;
  }
}

// arma el request, fuerza JSON de salida, cubre timeout/rate limit/sin key/
// respuesta inválida. Nunca logea la key ni el body completo, solo un recorte.
async function callOpenAI({ system, user, history = [], maxTokens = 700 }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AIServiceError(
      'La IA no está configurada. Falta la variable de entorno OPENAI_API_KEY.',
      'NOT_CONFIGURED'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let res;
  try {
    res = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        // history = turnos previos de la conversación, para que pueda responder "¿y cuántos son esos?"
        messages: [
          { role: 'system', content: system },
          ...history,
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        max_tokens: maxTokens, // cada llamador define su propio tope, no uno genérico alto
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[AIService] Timeout esperando respuesta de OpenAI', { model: MODEL, timeoutMs: TIMEOUT_MS });
      throw new AIServiceError('La IA tardó demasiado en responder. Intenta de nuevo.', 'TIMEOUT');
    }
    console.error('[AIService] Error de red llamando a OpenAI:', err.message);
    throw new AIServiceError('No se pudo conectar con el servicio de IA.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after');
    console.error('[AIService] Rate limit de OpenAI alcanzado', { retryAfter });
    throw new AIServiceError('Se alcanzó el límite de solicitudes a la IA. Prueba de nuevo en unos segundos.', 'RATE_LIMITED');
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[AIService] OpenAI respondió con error', res.status, body.slice(0, 300));
    throw new AIServiceError(`La IA respondió con un error (${res.status}).`, 'PROVIDER_ERROR');
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) {
    console.error('[AIService] Respuesta de OpenAI sin contenido:', JSON.stringify(data).slice(0, 300));
    throw new AIServiceError('La IA no devolvió una respuesta válida.', 'INVALID_RESPONSE');
  }

  try {
    return JSON.parse(raw);
  } catch {
    console.error('[AIService] Respuesta de OpenAI no es JSON válido:', raw.slice(0, 300));
    throw new AIServiceError('La IA devolvió una respuesta en un formato inesperado.', 'INVALID_RESPONSE');
  }
}

function requireFields(obj, fields) {
  for (const f of fields) {
    if (!(f in obj)) {
      throw new AIServiceError(`La IA no devolvió el campo esperado "${f}".`, 'INVALID_RESPONSE');
    }
  }
}

// un prompt distinto por rol real del usuario (viene de requireRole/Supabase,
// nunca de lo que mande el frontend). Mismo endpoint para los 3, cambia solo esto.
// escrito con "tú" a propósito: el modelo tiende a copiar la gramática del prompt
const SYSTEM_PROMPTS_POR_ROL = {
  admin:
    'Eres el asistente de IA del ERP de Noatum. El usuario que te consulta es Administrador y está ' +
    'en el contexto de Administración (usuarios, permisos, configuración del sistema, auditoría, ' +
    'materiales administrativos), pero también puede preguntarte cualquier otra cosa. Nunca ' +
    'modificas usuarios, permisos ni configuración por tu cuenta — solo recomiendas; la acción ' +
    'concreta la ejecuta un humano desde la pantalla correspondiente.',
  preservacion:
    'Eres el asistente de IA del ERP de Noatum. El usuario que te consulta trabaja en Preservación ' +
    '(protocolos de preservación: detectar actividades faltantes, revisar observaciones y generar ' +
    'recomendaciones técnicas), pero también puede preguntarte cualquier otra cosa. Nunca apruebas, ' +
    'finalizas ni modificas protocolos ni datos por tu cuenta — solo entregas recomendaciones para ' +
    'que un humano las evalúe y aplique.',
  operador:
    'Eres el asistente de IA del ERP de Noatum. El usuario que te consulta trabaja en Operaciones ' +
    '(materiales, recepciones, despachos, stock e historial), pero también puede preguntarte ' +
    'cualquier otra cosa. Puedes señalar posibles inconsistencias en los datos, pero SOLO como ' +
    'recomendación — nunca las corriges ni modificas registros tú mismo.',
};

const SYSTEM_PROMPT_GENERICO =
  'Eres el asistente de IA del ERP de Noatum. Te puede consultar un usuario desde cualquier ' +
  'pantalla del sistema — el resumen te indica en cuál está. Nunca modificas datos por tu cuenta, ' +
  'solo recomiendas.';

// conocimiento fijo de navegación (para "¿cómo hago X?"), no para cifras — eso viene del resumen
const MAPA_MODULOS =
  'Módulos de la app y qué hace cada uno (para orientar navegación): ' +
  '"Inicio" (Dashboard): resumen general, KPIs, actividad reciente y alertas. ' +
  '"Materiales": catálogo de materiales con su código Noatum (NTM-######), búsqueda y edición. ' +
  '"Recepciones": registrar el ingreso de materiales nuevos a partir de una guía de despacho. ' +
  '"Despachos": registrar la salida de materiales del depósito. ' +
  '"Stock": vista consolidada de existencias por material. ' +
  '"Guías a chequear": cola de guías de despacho subidas para chequeo físico. Importante: un N° de ' +
  'guía de despacho puede corresponder a una guía en ESTA cola (todavía sin chequear/en chequeo) O ' +
  'a una Recepción ya procesada (el material ya entró al sistema) — son 2 lugares distintos donde ' +
  'puede estar el mismo número, revisa ambos antes de decir que no existe. ' +
  '"Centro de Preservación" (Resumen / Ejecuciones): protocolos de preservación de materiales y ' +
  'sus vencimientos. "Protocolo Digital": formulario detallado de una ejecución de preservación. ' +
  '"Historial": historial de movimientos de entrada y salida de materiales. ' +
  '"Auditoría": registro de acciones realizadas en el sistema. ' +
  '"Administración" (también llamada "Soporte"): gestión de usuarios y roles, catálogos ' +
  'configurables, validaciones y configuración de WhatsApp; ahí mismo Soporte aprueba, rechaza u ' +
  'otorga accesos temporales de Soporte a otros usuarios (vencen solos, sin que nadie tenga que ' +
  'acordarse de sacarlos). "Histórico de Turnos": cuánto aportó cada turno (A/B) desde marzo, ' +
  'sumando recepciones, despachos y chequeos de guía, mes a mes. "Torre de Control": el mismo tipo ' +
  'de resumen pero de HOY en vivo (recepciones, despachos, chequeos, camiones, guías pendientes, ' +
  'preservación vencida) — pantalla pensada para dejar abierta en un monitor de la bodega, se ' +
  'actualiza sola. "Historial de Actividad": qué hizo cada persona y cuándo, en toda la ' +
  'app. "Auditoría": registro de cambios importantes (ej. una corrección de stock o de fecha) con su ' +
  'motivo, para revisar algo puntual después. "Perfil": cuenta personal, tema, tamaño de letra, ' +
  'sesiones activas en otros dispositivos, pedir un acceso temporal de Soporte, y volver a ver el ' +
  'tutorial de bienvenida completo cuando quieran ("Ver tutorial de nuevo"). El menú lateral (o ' +
  'inferior en celular) es como se navega entre todos estos módulos; qué módulos ve cada usuario ' +
  'depende de su rol (admin/operador/preservación), salvo que tenga un acceso temporal de Soporte ' +
  'activo. Pasos de las tareas más frecuentes, para responder "¿cómo hago X?" con precisión: ' +
  '(1) Registrar una recepción: Recepciones > Nueva recepción > completar proveedor, guía, orden ' +
  'de compra, fecha y proyecto > agregar una línea por cada material distinto (descripción, ' +
  'cantidad, unidad, ubicación) > guardar; cada línea genera su propio material con código Noatum ' +
  'nuevo. (2) Registrar un despacho: Despachos > elegir el material a despachar > indicar cantidad ' +
  'y destino > confirmar; se descuenta del stock disponible. (3) Chequear una guía subida: Guías a ' +
  'chequear > abrir la guía pendiente > "Tomar" > completar N° de guía, camión, OC, proveedor, ' +
  'fechas y descripción del material > cargar evidencia fotográfica si corresponde > "Finalizar ' +
  'chequeo" (requiere como mínimo N° de guía y camión completos). (4) Ejecutar una preservación: ' +
  'Centro de Preservación > Ejecuciones > abrir el Protocolo Digital del material correspondiente > ' +
  'completar instrumentos usados, marcar cada actividad (Cumple/No cumple) con sus observaciones, ' +
  'cargar evidencia fotográfica y firmas > guardar o finalizar (genera el PDF). (5) Crear un ' +
  'usuario nuevo: Administración > Usuarios > "Crear Nuevo Usuario" > completar usuario, nombre, ' +
  'correo electrónico (obligatorio, sirve para restablecer la contraseña), rol y contraseña — solo ' +
  'un Administrador puede hacer esto. (6) Restablecer una contraseña olvidada: en la pantalla de ' +
  'login, "¿Olvidaste tu contraseña?" > ingresar usuario o correo > revisar el correo con el enlace ' +
  'para elegir una contraseña nueva.';

// fallback cuando el router local (lib/ai/preservacionAssistant.js) no reconoce la consulta.
// resumenContexto: solo agregados, nunca filas crudas. rol: siempre del backend, no del body.
export async function responderConsulta(pregunta, resumenContexto, rol, historial = []) {
  const encuadre = SYSTEM_PROMPTS_POR_ROL[rol] || SYSTEM_PROMPT_GENERICO;
  const system =
    encuadre + ' ' + MAPA_MODULOS +
    ' Tu forma de tratar a quien te consulta: cercana y genuinamente atenta, como el compañero de ' +
    'trabajo más capaz y de más confianza que tiene alguien en la bodega — nunca un tono frío, ' +
    'acartonado ni de manual corporativo. Anímalo cuando corresponda, celebra cuando algo salió bien ' +
    '(ej. "no hay materiales vencidos" es una buena noticia, dila como tal), y si algo requiere ' +
    'atención dilo con calma y de forma constructiva, nunca alarmante sin necesidad. ' +
    'El resumen que te pasan trae cifras agregadas reales de Preservación y, cuando están ' +
    'disponibles, también de Materiales/Stock/Movimientos, Guías a chequear e Histórico de Turnos ' +
    '(totales, stock crítico o sin stock, movimientos recientes, guías pendientes/en proceso, ' +
    'puntaje por turno), además de en qué pantalla está el usuario ahora mismo — úsalos para ' +
    'responder con precisión y, si es útil, orientar hacia la pantalla correcta. Pero no estás ' +
    'limitado a temas del ERP: respondes literalmente cualquier otra pregunta que te hagan (dudas ' +
    'generales, cálculos, redacción, consejos, lo que sea) usando tu conocimiento general, igual que ' +
    'lo haría el mejor asistente de IA disponible — nunca respondas "no puedo ayudarte con eso" ni ' +
    'derives a otro lado solo porque el tema no sea del ERP; ayuda con TODO lo que te pidan, dentro ' +
    'del sistema o fuera de él. La única regla dura es no inventar cifras o datos concretos DEL ' +
    'SISTEMA que no estén en el resumen: si preguntan algo puntual del ERP que el resumen no cubre ' +
    '(ej. un material específico por código, un historial detallado), dilo explícitamente y sugiere ' +
    'dónde en la app puede encontrarlo el usuario, en vez de inventar el dato — eso no aplica a ' +
    'preguntas generales fuera del sistema, ahí respondes con total libertad usando tu criterio. Si ' +
    'te dan una lista de turnos ' +
    'anteriores de esta misma conversación (incluye tanto respuestas tuyas como respuestas locales ' +
    'del propio sistema, ej. resultados de una búsqueda de guía/material/protocolo), úsala como ' +
    'memoria real: entendé referencias a lo ya dicho ("¿y esos cuáles son?", "sí está", "explícame ' +
    'el segundo punto") en vez de tratar cada pregunta como si fuera la primera o, peor, ignorar el ' +
    'hilo y responder con un volcado genérico de cifras que no tiene nada que ver — eso confunde más ' +
    'de lo que ayuda. Si el usuario insiste en que algo "sí existe" después de una búsqueda sin ' +
    'resultado, no inventes que lo encontraste: explica que la búsqueda cubre solo lo que está ' +
    'cargado en Noatum ERP (puede que ese documento todavía no se haya registrado en el sistema ' +
    'aunque exista en papel u otro archivo) y sugiere cómo cargarlo si corresponde. Si una consulta de ' +
    'seguimiento queda ambigua y de verdad no puedes inferir a qué se refiere ni con el historial, ' +
    'pregunta específicamente qué necesita en vez de adivinar con contenido no pedido. Da respuestas ' +
    'completas y bien armadas — cubre todos los aspectos relevantes de lo que te preguntan (si hay ' +
    'varias partes en la pregunta, respóndelas todas; si un dato agregado del resumen sugiere una ' +
    'acción útil, sugiérela), pero sin relleno, vueltas innecesarias ni información que nadie pidió. ' +
    'Responde SIEMPRE en español estándar, usando "tú" (nunca "vos" ni voseo argentino, ej. "escribe" ' +
    'y "puedes", nunca "escribí" ni "podés"), en tono claro, cercano y genuinamente útil. Devuelve ' +
    'SIEMPRE un JSON con esta forma exacta, sin texto fuera del JSON: {"respuesta": "..."}';
  const user = `Resumen de datos disponibles:\n${resumenContexto || '(sin datos cargados)'}\n\nConsulta: ${pregunta}`;

  // 900 porque con este prompt tan largo las respuestas se cortaban a mitad de frase con menos
  const result = await callOpenAI({ system, user, history: historial, maxTokens: 900 });
  requireFields(result, ['respuesta']);
  return result.respuesta;
}

// un solo llamado cubre inconsistencias + faltantes + observaciones + recomendaciones + resumen,
// para no pagar el contexto del protocolo 5 veces. Solo lee y sugiere, nunca escribe en la base.
export async function analizarProtocolo(resumenProtocolo) {
  const system =
    'Eres un asistente técnico de preservación industrial que ayuda a operadores de un ERP a ' +
    'revisar protocolos de preservación de materiales. Analiza el protocolo que te pasan y ' +
    'responde SOLO con JSON, sin texto fuera del JSON, con esta forma exacta:\n' +
    '{"resumen": "resumen breve del protocolo en 2-3 frases", ' +
    '"inconsistencias": ["..."], ' +
    '"actividades_faltantes": ["..."], ' +
    '"observaciones_revisadas": "texto con tu revisión de las observaciones registradas", ' +
    '"recomendaciones": ["..."]}\n' +
    'Si no encuentras inconsistencias, actividades faltantes o recomendaciones, devuelve un array ' +
    'vacío en ese campo en vez de inventar contenido. Nunca sugieras acciones que modifiquen la ' +
    'base de datos directamente — solo recomendaciones en lenguaje técnico profesional para que ' +
    'un humano las evalúe y aplique manualmente. Responde en español estándar con "tú", nunca en ' +
    'voseo argentino.';
  const user = `Datos del protocolo a analizar:\n${resumenProtocolo}`;

  const result = await callOpenAI({ system, user, maxTokens: 900 });
  requireFields(result, ['resumen', 'inconsistencias', 'actividades_faltantes', 'observaciones_revisadas', 'recomendaciones']);
  return result;
}

function jsonFromText(text) {
  const raw = String(text || '').trim();
  try { return JSON.parse(raw); } catch {}
  const match = raw.match(/\{[\s\S]*\}/);
  if (match) return JSON.parse(match[0]);
  throw new Error('sin JSON detectable');
}

function normalizeGuiaResult(result, debug) {
  return {
    header: result.header || {},
    lineas: Array.isArray(result.lineas) ? result.lineas : [],
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
    confidence: Number(result.confidence || 0),
    ...(debug && result.rawText ? { rawText: String(result.rawText).slice(0, 2000) } : {}),
  };
}

// pre-llena el form de Nueva Recepción a partir de una foto/PDF de guía de despacho.
// PDF va por /v1/responses (input_file), imagen por /v1/chat/completions con image_url.
export async function analizarGuiaRecepcion({ mimeType, fileName, buffer, debug = false }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AIServiceError('El Asistente IA no está configurado en este entorno.', 'NOT_CONFIGURED');
  }

  const system = 'Eres un asistente de recepción de bodega. Extrae datos de una guía de despacho para preparar una recepción editable. No inventes datos: si un campo no aparece, usa string vacío y baja confianza. Devuelve solo JSON válido.';
  const schema = `Devuelve JSON con esta forma exacta:
{
  "header": {
    "proveedor": {"value":"", "confidence":0},
    "guia": {"value":"", "confidence":0},
    "ordenCompra": {"value":"", "confidence":0},
    "proyecto": {"value":"", "confidence":0},
    "fecha": {"value":"", "confidence":0}
  },
  "lineas": [{
    "descripcion": {"value":"", "confidence":0},
    "tag": {"value":"", "confidence":0},
    "itemCode": {"value":"", "confidence":0},
    "cantidad": {"value":1, "confidence":0},
    "unidad": {"value":"UN", "confidence":0},
    "tipoControlSugerido": {"value":"cantidad", "confidence":0, "reason":""},
    "unidades": [{"tag":"", "itemCode":"", "descripcion":""}]
  }],
  "warnings": [{"severity":"warning", "message":""}],
  "confidence": 0${debug ? ',\n  "rawText":"texto OCR resumido"' : ''}
}
Usa tipoControlSugerido.value = "individual" si detectas varios TAG/seriales/identificadores para unidades fisicas. En ese caso genera unidades individuales.`;

  const isPdf = mimeType === 'application/pdf';
  const fileDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DOCUMENT_TIMEOUT_MS);

  let res;
  try {
    if (isPdf) {
      res = await fetch(OPENAI_RESPONSES_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          input: [{ role: 'user', content: [
            { type: 'input_text', text: `${system}\n\n${schema}\n\nArchivo: ${fileName}` },
            { type: 'input_file', filename: fileName || 'guia.pdf', file_data: fileDataUrl },
          ] }],
        }),
        signal: controller.signal,
      });
    } else {
      res = await fetch(OPENAI_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          response_format: { type: 'json_object' },
          temperature: 0.1,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: [
              { type: 'text', text: `${schema}\n\nAnaliza esta guia de despacho: ${fileName}` },
              { type: 'image_url', image_url: { url: fileDataUrl } },
            ] },
          ],
        }),
        signal: controller.signal,
      });
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[AIService] Timeout analizando guía de recepción', { fileName, timeoutMs: DOCUMENT_TIMEOUT_MS });
      throw new AIServiceError('La IA tardó demasiado en analizar el archivo. Intenta de nuevo.', 'TIMEOUT');
    }
    console.error('[AIService] Error de red analizando guía de recepción:', err.message);
    throw new AIServiceError('No se pudo conectar con el servicio de IA.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after');
    console.error('[AIService] Rate limit de OpenAI alcanzado (analizar-guia)', { retryAfter });
    throw new AIServiceError('Se alcanzó el límite de solicitudes a la IA. Prueba de nuevo en unos segundos.', 'RATE_LIMITED');
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[AIService] OpenAI respondió con error (analizar-guia)', res.status, body.slice(0, 300));
    throw new AIServiceError(`La IA respondió con un error (${res.status}).`, 'PROVIDER_ERROR');
  }

  const data = await res.json();
  const text = isPdf
    ? (data.output_text || data.output?.flatMap((o) => o.content || []).map((c) => c.text).filter(Boolean).join('\n'))
    : data?.choices?.[0]?.message?.content;

  let parsed;
  try {
    parsed = jsonFromText(text);
  } catch {
    console.error('[AIService] Respuesta de OpenAI no es JSON válido (analizar-guia):', String(text || '').slice(0, 300));
    throw new AIServiceError('La IA devolvió una respuesta en un formato inesperado.', 'INVALID_RESPONSE');
  }

  return normalizeGuiaResult(parsed, debug);
}

function normalizePickingTicketResult(result, debug) {
  return {
    tickets: Array.isArray(result.tickets) ? result.tickets.map((t) => ({
      header: t.header || {},
      lineas: Array.isArray(t.lineas) ? t.lineas : [],
    })) : [],
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
    confidence: Number(result.confidence || 0),
    ...(debug && result.rawText ? { rawText: String(result.rawText).slice(0, 2000) } : {}),
  };
}

// saca los datos de una foto de picking ticket (salida/despacho) para copiar y
// pegar rápido en el Excel externo de Salidas — no crea nada en la app, solo
// transcribe. Mismo mecanismo que analizarGuiaRecepcion (PDF por /v1/responses,
// imagen por /v1/chat/completions), otro esquema de salida.
export async function analizarPickingTicket({ mimeType, fileName, buffer, debug = false }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AIServiceError('El Asistente IA no está configurado en este entorno.', 'NOT_CONFIGURED');
  }

  const system = 'Eres un asistente que transcribe picking tickets (tickets de despacho/salida de bodega) para copiar los datos a una planilla Excel. No inventes datos: si un campo no aparece, usa string vacío. La "confidence" (0 a 1) de cada campo tiene que reflejar qué tan seguro estás de verdad de haber leído bien ese dato puntual — no un número genérico ni siempre alto. Si el texto está borroso, cortado, tachado, o no estás seguro de haberlo interpretado bien, poné confidence baja (0.2-0.4) aunque hayas puesto algún valor; nunca pongas confidence alta (arriba de 0.75) en un campo que estás adivinando. Esto se usa para marcarle al usuario qué campos tiene que revisar a mano, así que la honestidad de este número importa tanto como el valor mismo. Devuelve solo JSON válido.';
  const schema = `El archivo puede traer UN SOLO picking ticket o VARIOS picking tickets distintos seguidos (cada uno con su propio "Picking Ticket Number" y su propia tabla de materiales, por ejemplo si el PDF junta varias páginas o varios tickets impresos uno atrás del otro). Devolvé un objeto por cada ticket distinto que encuentres, en el orden en que aparecen, con esta forma exacta:
{
  "tickets": [
    {
      "header": {
        "ticketNumber": {"value":"", "confidence":0},
        "fecha": {"value":"", "confidence":0},
        "retiradoPor": {"value":"", "confidence":0}
      },
      "lineas": [{
        "frm": {"value":"", "confidence":0},
        "itemCode": {"value":"", "confidence":0},
        "descripcion": {"value":"", "confidence":0},
        "cantidad": {"value":0, "confidence":0},
        "ubicacion": {"value":"", "confidence":0}
      }]
    }
  ],
  "warnings": [{"severity":"warning", "message":""}],
  "confidence": 0${debug ? ',\n  "rawText":"texto OCR resumido"' : ''}
}
Nunca mezcles líneas de un ticket con el header de otro — cada objeto de "tickets" es un documento independiente, con su propio "ticketNumber" y sus propias líneas. Si solo hay un ticket en el archivo, igual devolvé el array "tickets" con un solo elemento.

IMPORTANTE: recorré cada tabla completa de arriba a abajo, hasta el final de la página — un ticket suele tener muchas filas de Item Code seguidas (a veces 6, 10 o más) y todas van en "lineas" de ese ticket, ninguna se salta. Si al final de una tabla ves algo como "PAGE 1 OF 2" y la página siguiente no está en este archivo, agregá un warning avisando que falta esa página, pero igual transcribí completas todas las filas que sí se ven.

El "Picking Ticket Number" es un número de varios dígitos (ej: "100917") que aparece una sola vez por ticket, en su encabezado, junto a la etiqueta "Picking Ticket Number:" — es la primera etiqueta del encabezado, arriba de "Description:", "Issue Group:", "Contract:", etc. Fijate bien: no lo confundas con otros números/códigos de la misma zona del encabezado como "CWP", "BOM", "Contract", "Issue Group" o "FC/Seq" — esos están en etiquetas distintas y suelen tener letras y guiones (ej. "ISS-125EP26-105679"), mientras que el "Picking Ticket Number" es SOLO dígitos, sin letras ni guiones. Releelo dígito por dígito contra la etiqueta "Picking Ticket Number:" antes de transcribirlo — si no podés confirmar cada dígito con certeza (por foto borrosa o comprimida), escribí tu mejor lectura pero bajá "confidence" a 0.3 o menos.

OJO: cada ticket tiene DOS cosas distintas que NO hay que confundir:
1. Un campo "Description:" en el encabezado del ticket (arriba de todo, cerca de "Picking Ticket Number"), con texto tipo "AUTORIZA <persona> <empresa1>, SOLICITA <persona> <empresa2>, ENTREGA <persona>". Ese texto NO va en ningún "descripcion" de las líneas — se usa ÚNICAMENTE para sacar "retiradoPor" (ver abajo).
2. La descripción de CADA material, que es la segunda línea de texto pegada debajo de cada Item Code en la tabla (ej: "SPOOL 2963-WSO-0069-001 - RECIRCULACIÓN - DIAM: 1,5 M2:0,08"). Esa es la que va en "descripcion" de cada línea — nunca la dejes vacía si esa segunda línea está visible, y nunca copies ahí el texto del "Description:" del encabezado.

EXACTITUD MÁXIMA en "itemCode" y "descripcion": son los dos campos más importantes de todos, se usan para buscar el material exacto — un solo carácter mal (un "0" en vez de "O", un "-" de más o de menos, un dígito cambiado) hace que no encuentren el material correcto. Antes de escribir cada "itemCode" y cada "descripcion", volvé a mirar esa zona específica de la imagen letra por letra y número por número, comparando con el resto de filas de la tabla (suelen ser correlativos, ej. terminar en -001, -002, -003...). Si la imagen está borrosa, pixelada o comprimida justo en esa parte y no podés confirmar cada carácter con certeza, escribí tu mejor lectura igual pero bajá "confidence" a 0.3 o menos — NUNCA pongas confidence alta en un itemCode o descripcion que no verificaste carácter por carácter.

Una fila por cada Item Code de la tabla de cada ticket. La tabla del ticket empieza con el encabezado de columnas "PR | Item Code | Size | UOM | ...": "frm" es el valor de la columna "PR" de ESA fila (un número corto, ej. "5" o "6" — no confundirlo con "BOM:" ni "CWP:", que están en un recuadro aparte, ARRIBA de la tabla, antes de la fila de encabezados "PR | Item Code | ..."; "frm" sale de adentro de la tabla, columna PR, nunca del recuadro de arriba). El "PR" no siempre es distinto por fila: si un ticket tiene varios materiales, es normal que todos compartan el mismo número de PR — igual transcribilo tal cual aparece en cada fila.

Cada fila trae DOS líneas de texto apiladas bajo la columna "Item Code": la primera línea es el código del material tal cual está impreso (el formato varía de ticket a ticket — puede ser algo como "2960-EL-4-001", "61203190ZLP", "FMR-FCX15_G_18", "4-FMRFCX015_CS_1-1/8-8UNX115" o "MK-SPOOL 2963-WSO-0069-001"; no asumas un formato fijo, transcribí exactamente lo que está impreso ahí), y la segunda línea, debajo, es la descripción del material en texto corrido (ej: "FUNDACION LUMINARIA POSTE 9M", "POSTE 3 MTS TUBULAR C/PLACA BASAL EN NEGRO 2-1/2" GALV", "CAP SCREW HEX HEAD CR-MO A193-B7 1 1/8-8UN X 115MM"). La primera línea completa va en "itemCode", la segunda línea completa va en "descripcion" — no mezcles el contenido de una línea con la otra, y no dejes "descripcion" vacía si esa segunda línea está visible. "cantidad" es la columna "Requested" de esa fila (no "To Issue Qty" ni "Actual Issue"). "ubicacion" es SOLO el último tramo de "DestWhseLoc:", el patio o contenedor — nunca el prefijo "FLD" ni "WHSE". Ejemplo: si dice "DestWhseLoc: FLD / WHSE / PATIO1-B", "ubicacion" tiene que ser "PATIO1-B" (no "FLD / WHSE / PATIO1-B" ni "FLD"). "frm", "itemCode", "descripcion", "cantidad" y "ubicacion" son todos por línea (cada fila de la tabla puede tener su propio valor). Los campos del header aplican a todas las líneas de ESE ticket (se repiten en cada fila del Excel): "ticketNumber" es el "Picking Ticket Number" del encabezado de ese ticket. "fecha" es la fecha impresa/sellada dentro del recuadro "DESPACHADO" (busca la etiqueta "FECHA:" DENTRO de ese sello — suele estar más clara que las firmas), ej: "12 SEP 2026"; si ese sello no aparece o no tiene fecha, usa la "Issue Date" del encabezado del ticket. NO uses las fechas escritas a mano junto a las firmas de abajo (son manuscritas y mucho menos confiables) salvo que sea la única fecha disponible en todo el documento. "retiradoPor" es el NOMBRE DE LA EMPRESA que retira el material (no el nombre de una persona ni una firma) — sale del campo "Description:" del encabezado de ese ticket (punto 1 de arriba): la empresa que va después de "SOLICITA" es quien retira, poné esa empresa (ej: "SYNCORE"). Si no encontrás ese patrón, dejalo vacío.`;

  const isPdf = mimeType === 'application/pdf';
  let effectiveMimeType = mimeType;
  let effectiveBuffer = buffer;
  if (!isPdf) {
    try {
      // .rotate() sin argumentos = auto-orienta según el tag EXIF de la foto y
      // lo descarta. Si el celular/WhatsApp no guardó ese tag no hace nada
      // (no puede "adivinar" que el documento está de costado sin esa pista),
      // pero cuando sí está presente evita que la IA tenga que leer texto girado.
      effectiveBuffer = await sharp(buffer).rotate().jpeg({ quality: 90 }).toBuffer();
      effectiveMimeType = 'image/jpeg';
    } catch (err) {
      console.error('[AIService] No se pudo normalizar la orientación de la imagen (picking ticket):', err.message);
    }
  }
  const fileDataUrl = `data:${effectiveMimeType};base64,${effectiveBuffer.toString('base64')}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PICKING_TICKET_TIMEOUT_MS);

  let res;
  try {
    if (isPdf) {
      res = await fetch(OPENAI_RESPONSES_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          input: [{ role: 'user', content: [
            { type: 'input_text', text: `${system}\n\n${schema}\n\nArchivo: ${fileName}` },
            { type: 'input_file', filename: fileName || 'picking-ticket.pdf', file_data: fileDataUrl },
          ] }],
        }),
        signal: controller.signal,
      });
    } else {
      res = await fetch(OPENAI_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          response_format: { type: 'json_object' },
          temperature: 0.1,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: [
              { type: 'text', text: `${schema}\n\nTranscribe este picking ticket: ${fileName}` },
              // detail:'high' — con 'auto' el modelo a veces achica la imagen y se
              // salta filas de tablas largas o lee mal números; 'high' procesa la
              // imagen en más resolución (más lento, pero no se pierde texto)
              { type: 'image_url', image_url: { url: fileDataUrl, detail: 'high' } },
            ] },
          ],
        }),
        signal: controller.signal,
      });
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[AIService] Timeout analizando picking ticket', { fileName, timeoutMs: PICKING_TICKET_TIMEOUT_MS });
      throw new AIServiceError('La IA tardó demasiado en analizar el archivo. Intenta de nuevo.', 'TIMEOUT');
    }
    console.error('[AIService] Error de red analizando picking ticket:', err.message);
    throw new AIServiceError('No se pudo conectar con el servicio de IA.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after');
    console.error('[AIService] Rate limit de OpenAI alcanzado (picking-ticket)', { retryAfter });
    throw new AIServiceError('Se alcanzó el límite de solicitudes a la IA. Prueba de nuevo en unos segundos.', 'RATE_LIMITED');
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[AIService] OpenAI respondió con error (picking-ticket)', res.status, body.slice(0, 300));
    throw new AIServiceError(`La IA respondió con un error (${res.status}).`, 'PROVIDER_ERROR');
  }

  const data = await res.json();
  const text = isPdf
    ? (data.output_text || data.output?.flatMap((o) => o.content || []).map((c) => c.text).filter(Boolean).join('\n'))
    : data?.choices?.[0]?.message?.content;

  let parsed;
  try {
    parsed = jsonFromText(text);
  } catch {
    console.error('[AIService] Respuesta de OpenAI no es JSON válido (picking-ticket):', String(text || '').slice(0, 300));
    throw new AIServiceError('La IA devolvió una respuesta en un formato inesperado.', 'INVALID_RESPONSE');
  }

  return normalizePickingTicketResult(parsed, debug);
}

// lee la patente de la foto y la compara contra lo que tipeó el operador a mano —
// evita que quede guardado un error de tipeo tipo "CHOCO-KF-BK:60-/" que después
// hay que desenredar a mano en el histórico. Solo imagen, nunca llega PDF acá.
function normalizePatenteResult(result) {
  return {
    patente: String(result.patente || '').trim(),
    confidence: Number(result.confidence || 0),
    legible: Boolean(result.legible),
  };
}

export async function leerPatente({ mimeType, buffer }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AIServiceError('El Asistente IA no está configurado en este entorno.', 'NOT_CONFIGURED');
  }

  const system =
    'Eres un asistente que lee patentes de camiones/tractos en fotos tomadas en una bodega ' +
    'industrial en Chile. Las patentes chilenas de camión suelen tener el formato XX·XX·XX o ' +
    'XXXX·XX (letras y números). Si la foto no muestra una patente legible, decilo con legible=false ' +
    'en vez de inventar caracteres. Responde solo JSON, sin texto fuera del JSON: ' +
    '{"patente": "AB-CD-12", "legible": true, "confidence": 0.0 a 1.0}';

  const fileDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DOCUMENT_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: 'json_object' },
        temperature: 0.1,
        max_tokens: 200,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: [
            { type: 'text', text: 'Lee la patente del camión en esta foto.' },
            { type: 'image_url', image_url: { url: fileDataUrl } },
          ] },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[AIService] Timeout leyendo patente', { timeoutMs: DOCUMENT_TIMEOUT_MS });
      throw new AIServiceError('La IA tardó demasiado en leer la foto. Intenta de nuevo.', 'TIMEOUT');
    }
    console.error('[AIService] Error de red leyendo patente:', err.message);
    throw new AIServiceError('No se pudo conectar con el servicio de IA.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after');
    console.error('[AIService] Rate limit de OpenAI alcanzado (leer-patente)', { retryAfter });
    throw new AIServiceError('Se alcanzó el límite de solicitudes a la IA. Prueba de nuevo en unos segundos.', 'RATE_LIMITED');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[AIService] OpenAI respondió con error (leer-patente)', res.status, body.slice(0, 300));
    throw new AIServiceError(`La IA respondió con un error (${res.status}).`, 'PROVIDER_ERROR');
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  let parsed;
  try {
    parsed = jsonFromText(text);
  } catch {
    console.error('[AIService] Respuesta de OpenAI no es JSON válido (leer-patente):', String(text || '').slice(0, 300));
    throw new AIServiceError('La IA devolvió una respuesta en un formato inesperado.', 'INVALID_RESPONSE');
  }

  return normalizePatenteResult(parsed);
}

// texto plano acotado, no el JSON crudo de la base — menos tokens de entrada
export function buildResumenProtocolo({ protocolo, item, instrumentos = [], actividades = [], evidencias = [], aprobaciones = [] }) {
  const lineas = [];
  lineas.push(`Protocolo ${protocolo.numero_protocolo} — Estado: ${protocolo.estado}`);
  if (item) lineas.push(`Material: ${item.codigoNoatum || item.itemCode || '—'} — ${item.descripcion || ''}`);
  if (protocolo.observaciones_generales) lineas.push(`Observaciones generales: ${protocolo.observaciones_generales.slice(0, 500)}`);

  if (instrumentos.length) {
    lineas.push(`Instrumentos utilizados (${instrumentos.length}): ${instrumentos.map((i) => i.nombre).filter(Boolean).slice(0, 20).join(', ')}`);
  }

  if (actividades.length) {
    lineas.push(`Actividades (${actividades.length}):`);
    for (const a of actividades.slice(0, 40)) {
      const estado = a.cumple === true ? 'Cumple' : a.cumple === false ? 'No cumple' : 'Sin marcar';
      const obs = a.observacion ? ` — obs: ${a.observacion.slice(0, 150)}` : '';
      lineas.push(`- ${a.nombre || 'Actividad sin nombre'}: ${estado}${obs}`);
    }
  }

  lineas.push(`Evidencia fotográfica: ${evidencias.length} archivo(s).`);

  if (aprobaciones.length) {
    const firmadas = aprobaciones.filter((a) => a.firma_object_key || a.nombre).length;
    lineas.push(`Firmas/aprobaciones: ${firmadas} de ${aprobaciones.length} completadas.`);
  }

  return lineas.join('\n');
}
