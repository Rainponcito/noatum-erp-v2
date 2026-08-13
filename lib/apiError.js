import { NextResponse } from 'next/server';

// Respuesta de error segura y única para toda la API: el detalle técnico
// real (mensaje de Postgres/Supabase, stack, nombres de tabla) se registra
// SOLO en el log del servidor — nunca viaja al cliente. `publicMessage` es
// el texto entendible que sí ve el usuario. Usar en el catch de cualquier
// route handler en vez de `NextResponse.json({ error: err.message })`.
export function serverError(err, publicMessage = 'Ocurrió un error inesperado. Intenta nuevamente.', status = 500) {
  console.error(err);
  return NextResponse.json({ error: publicMessage }, { status });
}
