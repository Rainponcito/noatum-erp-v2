// Ubicación aproximada (ciudad/región/país + bandera) e institución/ISP
// (ej. "Movistar Chile", "Google LLC" si viene de un datacenter/VPN) a
// partir de una IP pública — se llama UNA sola vez, al crear la sesión
// en el login (ver
// lib/auth/sessions.js), y el resultado queda guardado en la fila. Así
// la pestaña "Sesiones" de Administración no depende de golpear ningún
// servicio externo cada vez que alguien la abre, solo la primera vez.
//
// 3 proveedores en cadena, todos sin API key: los servicios gratuitos de
// geo-IP suelen bloquear o limitar tráfico que viene de IPs compartidas
// de datacenter (exactamente lo que es Vercel) — un solo proveedor podía
// fallar SIEMPRE sin que se notara (el login seguía funcionando, la
// sesión quedaba guardada, solo sin ciudad/país, y nada quedaba
// registrado en ningún lado para poder diagnosticarlo). Si el primero no
// responde o rechaza la consulta, se prueba el siguiente antes de
// rendirse — y cada intento fallido queda en los logs del servidor
// (Vercel → Functions → Logs) para poder ver exactamente cuál está
// fallando y por qué.
const TIMEOUT_MS = 1800;

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '127.0.0.1') return true;
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

// 🇨🇱 a partir de "CL" — cada letra ASCII se traduce a su símbolo
// "regional indicator" (par sustituto Unicode), la técnica estándar para
// armar emojis de bandera sin ningún set de imágenes/librería.
export function bandera(codigoPais) {
  if (!codigoPais || codigoPais.length !== 2) return null;
  const puntos = [...codigoPais.toUpperCase()].map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...puntos);
}

async function fetchConTimeout(url, opts) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ip-api.com: sin key, HTTP (no HTTPS en el free tier, pero acá es
// tráfico servidor-a-servidor por una IP — no un dato sensible ni hay
// mixed-content del que preocuparse), muy tolerante con IPs de
// datacenter. Va primero por ser, en la práctica, el más confiable de
// los tres para pegarle desde un servidor compartido como Vercel.
async function viaIpApiCom(ip) {
  // isp/org (ver comentario de `institucion` más abajo): agregados a
  // `fields` a propósito, el resto de los campos pedidos no cambia.
  const res = await fetchConTimeout(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,city,regionName,country,countryCode,isp,org`);
  if (!res.ok) throw new Error(`ip-api.com respondió ${res.status}`);
  const data = await res.json();
  if (data.status !== 'success') throw new Error(`ip-api.com: ${data.message || 'sin éxito'}`);
  return { ciudad: data.city || null, region: data.regionName || null, pais: data.country || null, paisCodigo: data.countryCode || null, institucion: data.isp || data.org || null };
}

// ipwho.is: sin key, HTTPS.
async function viaIpWhoIs(ip) {
  const res = await fetchConTimeout(`https://ipwho.is/${encodeURIComponent(ip)}`);
  if (!res.ok) throw new Error(`ipwho.is respondió ${res.status}`);
  const data = await res.json();
  if (!data.success) throw new Error(`ipwho.is: ${data.message || 'sin éxito'}`);
  return { ciudad: data.city || null, region: data.region || null, pais: data.country || null, paisCodigo: data.country_code || null, institucion: data.connection?.isp || data.connection?.org || null };
}

// ipapi.co: sin key, HTTPS — último recurso (el que ya se sabe que
// rechaza tráfico de servidores compartidos con más frecuencia).
async function viaIpApiCo(ip) {
  const res = await fetchConTimeout(`https://ipapi.co/${encodeURIComponent(ip)}/json/`);
  if (!res.ok) throw new Error(`ipapi.co respondió ${res.status}`);
  const data = await res.json();
  if (!data || data.error) throw new Error(`ipapi.co: ${data?.reason || 'sin éxito'}`);
  return { ciudad: data.city || null, region: data.region || null, pais: data.country_name || null, paisCodigo: data.country_code || null, institucion: data.org || null };
}

const PROVEEDORES = [
  { nombre: 'ip-api.com', fn: viaIpApiCom },
  { nombre: 'ipwho.is', fn: viaIpWhoIs },
  { nombre: 'ipapi.co', fn: viaIpApiCo },
];

export async function lookupGeo(ip) {
  if (isPrivateIp(ip)) return null;

  for (const { nombre, fn } of PROVEEDORES) {
    try {
      const resultado = await fn(ip);
      console.log(`[geoip] ${nombre} resolvió ${ip} -> ${resultado.ciudad || '?'}, ${resultado.pais || '?'} (${resultado.institucion || 'sin institución'})`);
      return { ...resultado, bandera: bandera(resultado.paisCodigo) };
    } catch (err) {
      console.error(`[geoip] ${nombre} falló para ${ip}:`, err.message);
    }
  }
  console.error(`[geoip] Los 3 proveedores fallaron para ${ip} — sesión se guarda sin ciudad/país.`);
  return null;
}
