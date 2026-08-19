import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { isAIConfigured, leerPatente, AIServiceError } from '@/lib/ai/AIService';

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Traduce cada código de AIServiceError al status HTTP correspondiente —
// mismo criterio que app/api/recepciones/asistente/analizar-guia/route.js.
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

// "La cámara no miente": lee la patente/identificación del camión desde
// una foto — usado junto al campo "Camión" del chequeo de guía (ver
// ChequeoGuiaModal.jsx) para avisar si lo tipeado a mano no coincide con
// lo que dice la foto, antes de guardar el dato con un error.
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;

  if (!isAIConfigured()) {
    return NextResponse.json({ error: 'El Asistente IA no está configurado en este entorno.', code: 'AI_NOT_CONFIGURED' }, { status: 503 });
  }

  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Debes subir una foto JPG, PNG o WEBP.' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: 'Tipo de archivo no permitido. Usa JPG, PNG o WEBP.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'La foto supera el máximo permitido de 8 MB.' }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await leerPatente({ mimeType: file.type, buffer });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[leer-patente] Error al leer la foto:', err.code || err.name, err.message);
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}
