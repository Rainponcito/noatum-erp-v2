import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { isAIConfigured, responderConsulta, AIServiceError } from '@/lib/ai/AIService';

// fallback cuando el router determinístico (lib/ai/preservacionAssistant.js)
// no reconoce la intención. Sin OPENAI_API_KEY responde 503, el frontend
// ya sabe mostrar "IA pendiente de configuración"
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
    // resumen ya viene acotado (conteos/agregados), no el detalle crudo —
    // ver buildResumenContexto en lib/ai/preservacionAssistant.js
    const resumen = typeof body?.resumen === 'string' ? body.resumen.slice(0, 4000) : '';
    const historial = sanitizeHistorial(body?.historial);

    // ojo: el rol para el prompt es SIEMPRE auth.user.role, nunca lo que
    // venga en el body (eso es solo para debug)
    const texto = await responderConsulta(pregunta, resumen, auth.user.role, historial);
    return NextResponse.json({ texto });
  } catch (err) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}

// últimos turnos de la conversación, para que la IA entienda referencias
// tipo "¿y esos cuáles son?". No se confía en la forma del body: se
// descarta lo que no calce, se recorta largo y cantidad.
const MAX_TURNOS_HISTORIAL = 8;
const MAX_LARGO_MENSAJE = 1500;

function sanitizeHistorial(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_TURNOS_HISTORIAL)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_LARGO_MENSAJE) }));
}

// mapea AIServiceError a status HTTP en vez de 500 genérico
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
