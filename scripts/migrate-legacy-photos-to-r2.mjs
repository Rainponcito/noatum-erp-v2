// Migra a Cloudflare R2 las fotos que quedaron en public/uploads/ de la
// época SQLite, y corrige las columnas `ruta` (evidencias) y `avatar`
// (usuarios) en Supabase para que apunten a la nueva URL pública.
//
// Ejecutar UNA sola vez, después de:
//   1. Correr supabase/schema.sql y supabase/data_seed.sql en Supabase.
//   2. Configurar las variables de R2 y Supabase en .env.local.
//
// Uso:
//   node --env-file=.env.local scripts/migrate-legacy-photos-to-r2.mjs
//
// Es seguro volver a ejecutarlo: si una fila ya apunta a una URL de R2
// (no empieza con "/uploads/"), se omite.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { uploadToR2 } from '../lib/storage/r2.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '..', 'public', 'uploads');

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY. Usa: node --env-file=.env.local scripts/migrate-legacy-photos-to-r2.mjs');
    process.exit(1);
  }
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function guessMimeType(fileName) {
  const ext = fileName.split('.').pop().toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function listFilesRecursive(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(listFilesRecursive(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

async function main() {
  const supabase = getSupabase();
  const files = listFilesRecursive(uploadsDir);

  if (files.length === 0) {
    console.log('No se encontraron archivos en public/uploads/. Nada que migrar.');
    return;
  }

  console.log(`Encontrados ${files.length} archivos en public/uploads/. Subiendo a R2...`);

  // legacyPath -> nuevaUrl, ej. "/uploads/movimiento/MV-0187/0_x.jpeg" -> "https://.../movimiento/MV-0187/0_x.jpeg"
  const urlMap = new Map();

  for (const filePath of files) {
    const relativeKey = path.relative(uploadsDir, filePath).split(path.sep).join('/');
    const legacyRuta = `/uploads/${relativeKey}`;
    const buffer = fs.readFileSync(filePath);
    const mimeType = guessMimeType(relativeKey);

    try {
      const publicUrl = await uploadToR2(buffer, relativeKey, mimeType);
      urlMap.set(legacyRuta, publicUrl);
      console.log(`OK  ${legacyRuta} -> ${publicUrl}`);
    } catch (err) {
      console.error(`FALLÓ ${legacyRuta}:`, err.message);
    }
  }

  console.log('\nActualizando referencias en Supabase...');

  // Tabla evidencias (ruta)
  const { data: evidencias, error: evidenciasErr } = await supabase
    .from('evidencias')
    .select('id, ruta')
    .like('ruta', '/uploads/%');
  if (evidenciasErr) throw new Error(evidenciasErr.message);

  for (const row of evidencias || []) {
    const nuevaUrl = urlMap.get(row.ruta);
    if (!nuevaUrl) continue;
    const { error } = await supabase.from('evidencias').update({ ruta: nuevaUrl }).eq('id', row.id);
    if (error) console.error(`Error actualizando evidencias.id=${row.id}:`, error.message);
    else console.log(`evidencias.id=${row.id} actualizado`);
  }

  // Tabla evidencias_preservacion (ruta)
  const { data: evidPres, error: evidPresErr } = await supabase
    .from('evidencias_preservacion')
    .select('id, ruta')
    .like('ruta', '/uploads/%');
  if (evidPresErr) throw new Error(evidPresErr.message);

  for (const row of evidPres || []) {
    const nuevaUrl = urlMap.get(row.ruta);
    if (!nuevaUrl) continue;
    const { error } = await supabase.from('evidencias_preservacion').update({ ruta: nuevaUrl }).eq('id', row.id);
    if (error) console.error(`Error actualizando evidencias_preservacion.id=${row.id}:`, error.message);
    else console.log(`evidencias_preservacion.id=${row.id} actualizado`);
  }

  // Tabla usuarios (avatar)
  const { data: usuarios, error: usuariosErr } = await supabase
    .from('usuarios')
    .select('username, avatar')
    .like('avatar', '/uploads/%');
  if (usuariosErr) throw new Error(usuariosErr.message);

  for (const row of usuarios || []) {
    const nuevaUrl = urlMap.get(row.avatar);
    if (!nuevaUrl) continue;
    const { error } = await supabase.from('usuarios').update({ avatar: nuevaUrl }).eq('username', row.username);
    if (error) console.error(`Error actualizando usuarios.username=${row.username}:`, error.message);
    else console.log(`usuarios.username=${row.username} actualizado`);
  }

  console.log('\nMigración de fotos legado a R2 finalizada.');
}

main().catch((err) => {
  console.error('La migración falló:', err);
  process.exit(1);
});
