import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { isAIConfigured, analizarPickingTicket, AIServiceError } from '@/lib/ai/AIService';

// un PDF con varias páginas/tickets puede tardar más que el límite por
// defecto de la función serverless (10s) — sin esto, Vercel corta la
// respuesta antes de que termine y el cliente recibe un error genérico
// sin JSON, aunque la IA todavía esté procesando
export const maxDuration = 90;

// Vercel rechaza con 413 (antes de que este código corra) cualquier
// request de más de ~4.5 MB — límite fijo de la plataforma, no de la app.
// Se deja un margen debajo de eso.
const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

// mismo criterio que app/api/recepciones/asistente/analizar-guia/route.js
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
  const auth = await requireRole(MODULE_ACCESS.despachos);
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
      return NextResponse.json({ error: 'El archivo pesa demasiado (máximo 4 MB). Sacá la foto con menos resolución, separá el PDF en menos páginas, o subí una foto por página en vez de un PDF pesado.' }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const debug = new URL(req.url).searchParams.get('debug') === '1';
    const result = await analizarPickingTicket({ mimeType: file.type, fileName: file.name, buffer, debug });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[analizar-picking-ticket] Error al analizar el archivo:', err.code || err.name, err.message);
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}
