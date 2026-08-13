import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { isAIConfigured, analizarGuiaRecepcion, AIServiceError } from '@/lib/ai/AIService';

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

// Traduce cada código de AIServiceError al status HTTP correspondiente —
// mismo criterio que app/api/ia/consulta/route.js.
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

export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.recepciones);
  if (!auth.ok) return auth.response;

  if (!isAIConfigured()) {
    return NextResponse.json({ error: 'El Asistente IA no está configurado en este entorno.', code: 'AI_NOT_CONFIGURED' }, { status: 503 });
  }

  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Debes subir un archivo PDF, JPG, PNG o WEBP.' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: 'Tipo de archivo no permitido. Usa PDF, JPG, PNG o WEBP.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'El archivo supera el máximo permitido de 15 MB.' }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const debug = new URL(req.url).searchParams.get('debug') === '1';
    const result = await analizarGuiaRecepcion({ mimeType: file.type, fileName: file.name, buffer, debug });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[analizar-guia] Error al analizar el archivo:', err.code || err.name, err.message);
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}
