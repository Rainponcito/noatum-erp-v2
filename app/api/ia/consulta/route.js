import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { isAIConfigured, responderConsulta, AIServiceError } from '@/lib/ai/AIService';

// Fallback del asistente de IA cuando el enrutador determinístico local
// (ver `lib/ai/preservacionAssistant.js`) no reconoce la intención de la
// consulta. Sin OPENAI_API_KEY configurada, responde 503 con un mensaje
// claro — el frontend ya sabe mostrar "IA pendiente de configuración" en
// ese caso, igual que el correo hace con EMAIL_NOT_CONFIGURED (ver
// lib/email/mailer.js).
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  if (!isAIConfigured()) {
    return NextResponse.json(
      { error: 'IA generativa no configurada', code: 'AI_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const pregunta = (body?.pregunta || '').trim();
    if (!pregunta) {
      return NextResponse.json({ error: 'La consulta no puede estar vacía' }, { status: 400 });
    }
    // El cliente ya arma un resumen acotado (conteos/agregados), nunca el
    // detalle crudo de materiales — ver `buildResumenContexto` en
    // `lib/ai/preservacionAssistant.js`.
    const resumen = typeof body?.resumen === 'string' ? body.resumen.slice(0, 4000) : '';
    const historial = sanitizeHistorial(body?.historial);

    // El rol que decide qué puede hacer/ver la IA es SIEMPRE el de la
    // sesión autenticada (auth.user.role, ya validado por requireRole
    // contra la tabla `usuarios`) — el body puede mandar `rol` solo para
    // depuración, pero nunca se usa para elegir el encuadre del prompt.
    const texto = await responderConsulta(pregunta, resumen, auth.user.role, historial);
    return NextResponse.json({ texto });
  } catch (err) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}

// El frontend manda los últimos turnos de ESTA conversación (memoria real
// para que la IA entienda referencias tipo "¿y esos cuáles son?") — nunca
// se confía en su forma: se descarta cualquier turno que no sea
// exactamente {role: 'user'|'assistant', content: string}, se recorta
// cada mensaje a un largo razonable y se limita la cantidad total, para
// no dejar que el body infle el costo/tamaño del prompt a OpenAI.
const MAX_TURNOS_HISTORIAL = 8;
const MAX_LARGO_MENSAJE = 1500;

function sanitizeHistorial(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_TURNOS_HISTORIAL)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_LARGO_MENSAJE) }));
}

// Traduce cada código de AIServiceError al status HTTP correspondiente
// (timeout, rate limit, sin configurar, respuesta inválida, error de red
// o del proveedor) en vez de devolver siempre 500 genérico.
function statusForError(err) {
  if (!(err instanceof AIServiceError)) return 500;
  switch (err.code) {
    case 'NOT_CONFIGURED': return 503;
    case 'TIMEOUT': return 504;
    case 'RATE_LIMITED': return 429;
    case 'INVALID_RESPONSE':
    case 'PROVIDER_ERROR':
    case 'NETWORK_ERROR':
    default: return 502;
  }
}
