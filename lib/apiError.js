import { NextResponse } from 'next/server';

// el detalle real (Postgres, stack, etc) solo va al log del server, nunca al cliente
export function serverError(err, publicMessage = 'Ocurrió un error inesperado. Intenta nuevamente.', status = 500) {
  console.error(err);
  return NextResponse.json({ error: publicMessage }, { status });
}
