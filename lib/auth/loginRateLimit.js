import { getSupabaseAdmin } from '@/lib/supabase/server';

// Freno a intentos repetidos de login, persistido en Supabase
// (`login_intentos`, ver supabase/migrations/2026_login_rate_limit.sql)
// para que valga entre TODAS las instancias de función de Vercel, no
// solo la que atendió el request — antes esto vivía en un Map en
// memoria de una sola instancia, y con varias instancias corriendo en
// paralelo un atacante podía repartir sus intentos entre ellas y
// esquivar el límite del todo.
//
// Si la migración todavía no corrió (tabla inexistente) o hay un error
// puntual de conexión, se falla ABIERTO (no bloquea login) en vez de
// tirar la app abajo — mismo criterio que el resto del código ante una
// falla de Supabase que no es "credenciales inválidas".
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
