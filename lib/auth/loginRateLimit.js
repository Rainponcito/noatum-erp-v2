import { getSupabaseAdmin } from '@/lib/supabase/server';

// persistido en Supabase (tabla login_intentos) para que valga entre todas las
// instancias de Vercel, no solo una — si no, se puede repartir el ataque entre instancias.
// si la tabla no existe o falla la conexión, falla ABIERTO (no bloquea login)
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const LOCK_MS = 10 * 60 * 1000;

export async function checkRateLimit(key) {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from('login_intentos').select('*').eq('clave', key).maybeSingle();
    if (error) throw error;
    if (!data) return { blocked: false };

    const now = Date.now();
    if (data.bloqueado_hasta) {
      const until = new Date(data.bloqueado_hasta).getTime();
      if (until > now) return { blocked: true, retryAfterMs: until - now };
      await supabase.from('login_intentos').delete().eq('clave', key);
      return { blocked: false };
    }
    if (now - new Date(data.primer_intento_at).getTime() > WINDOW_MS) {
      await supabase.from('login_intentos').delete().eq('clave', key);
      return { blocked: false };
    }
    return { blocked: false };
  } catch {
    return { blocked: false };
  }
}

export async function registerFailedAttempt(key) {
  try {
    const supabase = getSupabaseAdmin();
    const now = Date.now();
    const { data } = await supabase.from('login_intentos').select('*').eq('clave', key).maybeSingle();

    if (!data || now - new Date(data.primer_intento_at).getTime() > WINDOW_MS) {
      await supabase.from('login_intentos').upsert({
        clave: key,
        intentos: 1,
        primer_intento_at: new Date(now).toISOString(),
        bloqueado_hasta: null,
      });
      return;
    }

    const intentos = data.intentos + 1;
    const bloqueado_hasta = intentos >= MAX_ATTEMPTS ? new Date(now + LOCK_MS).toISOString() : null;
    await supabase.from('login_intentos').update({ intentos, bloqueado_hasta }).eq('clave', key);
  } catch {
    // Best-effort: si falla el registro, el próximo intento simplemente
    // no cuenta este — no es motivo para romper el flujo de login.
  }
}

export async function clearAttempts(key) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('login_intentos').delete().eq('clave', key);
  } catch {
    // Best-effort.
  }
}
