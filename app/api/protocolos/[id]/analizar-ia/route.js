import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES } from '@/lib/permissions';
import { isAIConfigured, analizarProtocolo, buildResumenProtocolo, AIServiceError } from '@/lib/ai/AIService';

// Análisis de un protocolo por IA: detecta inconsistencias, actividades
// faltantes, revisa observaciones y sugiere recomendaciones técnicas.
// Los datos del protocolo se releen siempre desde Supabase (nunca se
// aceptan del body) — la IA analiza lo que realmente está guardado, no
// lo que el cliente diga que hay. Es de solo lectura: no persiste nada,
// solo devuelve recomendaciones para que un humano las evalúe.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  if (!isAIConfigured()) {
    return NextResponse.json(
      { error: 'IA generativa no configurada', code: 'AI_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  try {
    const { id } = await params;
    const supabase = auth.supabase;

    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    const [{ data: instrumentos }, { data: actividades }, { data: evidencias }, { data: aprobaciones }] = await Promise.all([
      supabase.from('protocolo_instrumentos').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_actividades').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_evidencias').select('id').eq('protocolo_id', id),
      supabase.from('protocolo_aprobaciones').select('*').eq('protocolo_id', id).order('orden'),
    ]);

    let item = null;
    if (protocolo.item_id) {
      const { data } = await supabase.from('items').select('*').eq('id', protocolo.item_id).maybeSingle();
      item = data;
    }

    const resumen = buildResumenProtocolo({
      protocolo, item,
      instrumentos: instrumentos || [],
      actividades: actividades || [],
      evidencias: evidencias || [],
      aprobaciones: aprobaciones || [],
    });

    const analisis = await analizarProtocolo(resumen);
    return NextResponse.json(analisis);
  } catch (err) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusForError(err) });
  }
}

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
