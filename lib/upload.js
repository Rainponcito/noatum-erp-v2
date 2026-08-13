import { getSupabaseAdmin } from '@/lib/supabase/server';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';

// Guarda fotos (recepciones, despachos, items) en Cloudflare R2 y registra
// cada una en la tabla `evidencias`. Antes se escribían en
// public/uploads/{tipo}/{recordId}/... en disco local; eso no funciona en
// Vercel (filesystem efímero de solo lectura en producción), por eso ahora
// van a R2. La firma de la función y el resultado (fila en `evidencias`
// con una URL pública en `ruta`) son los mismos que antes.
export async function savePhotos(photos, tipo, recordId, usuario) {
  if (!photos || !photos.length) return;

  const supabase = getSupabaseAdmin();

  for (let i = 0; i < photos.length; i++) {
    const rawPhoto = photos[i];
    if (!rawPhoto) continue;

    // Si ya es una URL guardada (no empieza con data:), se omite.
    if (!rawPhoto.startsWith('data:')) continue;

    const parsed = parseDataUrl(rawPhoto);
    if (!parsed) continue;

    const { mimeType, buffer } = parsed;
    const ext = mimeType.split('/')[1] || 'jpg';

    const fileName = `${i}_${Date.now()}.${ext}`;
    const objectKey = `${tipo}/${recordId}/${fileName}`;

    await uploadToR2(buffer, objectKey, mimeType);
    const evidenceId = `${tipo}_${recordId}_${i}_${Date.now()}`;

    const { error } = await supabase.from('evidencias').upsert(
      {
        id: evidenceId,
        recordId,
        tipo,
        nombre: fileName,
        ruta: objectKey, // Guardar la ruta/key relativa del objeto R2
        mimeType,
        tamano: buffer.length,
        fecha: new Date().toISOString().slice(0, 10),
        usuario: usuario || 'sistema',
        estado: 'Activo',
        descripcion: '',
      },
      { onConflict: 'id' }
    );
    if (error) throw new Error(error.message);
  }
}

// Guarda las evidencias fotográficas de un chequeo de preservación en
// Cloudflare R2 y las registra en `evidencias_preservacion`. Antes vivía
// como función local dentro de app/api/ejecuciones/route.js; se movió aquí
// para compartir la misma lógica de subida que savePhotos().
export async function saveEvidenciasPreservacion(photos, preservacionId, usuario) {
  if (!photos || !photos.length) return;

  const supabase = getSupabaseAdmin();
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

  for (let i = 0; i < photos.length; i++) {
    const raw = photos[i];
    if (!raw || !raw.startsWith('data:')) continue;

    const parsed = parseDataUrl(raw);
    if (!parsed) continue;

    const mimeType = parsed.mimeType.toLowerCase();
    if (!allowed.includes(mimeType)) continue;

    const { buffer } = parsed;
    let ext = 'jpg';
    if (mimeType.includes('png')) ext = 'png';
    else if (mimeType.includes('webp')) ext = 'webp';

    const fileName = `img_${i}_${Date.now()}.${ext}`;
    const objectKey = `preservaciones/${preservacionId}/${fileName}`;

    await uploadToR2(buffer, objectKey, mimeType);
    const evidenceId = `ev_${preservacionId}_${i}_${Date.now()}`;
    const createdAt = new Date().toISOString();

    const { error } = await supabase.from('evidencias_preservacion').upsert(
      {
        id: evidenceId,
        preservacion_id: preservacionId,
        nombre: fileName,
        ruta: objectKey, // Guardar la ruta/key relativa del objeto R2
        mime_type: mimeType,
        size_bytes: buffer.length,
        usuario: usuario || 'sistema',
        created_at: createdAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw new Error(error.message);
  }
}

