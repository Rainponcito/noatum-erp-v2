import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';

export async function GET() {
  const auth = await requireRole(MODULE_ACCESS.auditoria);
  if (!auth.ok) return auth.response;

  try {
    const { data: rows, error } = await auth.supabase
      .from('auditoria')
      .select('*')
      .order('id', { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json(rows);
  } catch (err) {
    return serverError(err);
  }
}
