// Geolocaliza una IP (ciudad/región/país/institución) para la sesión de login.
// Se llama una sola vez al crear la sesión, no en cada carga de "Sesiones".
//
// 3 proveedores en cadena porque los free tier de geo-IP suelen rechazar
// tráfico de datacenter (Vercel es justamente eso). Si uno falla se prueba
// el siguiente; los fallos quedan en los logs de Vercel.
const TIMEOUT_MS = 1800;

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '127.0.0.1') return true;
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

// "CL" -> 🇨🇱: cada letra se mapea a su regional indicator Unicode, sin librería de imágenes.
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

// HTTP, no HTTPS (free tier), pero es tráfico servidor-servidor con solo una IP.
// Va primero: el más tolerante con IPs de datacenter de los tres.
async function viaIpApiCom(ip) {
  const res = await fetchConTimeout(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,city,regionName,country,countryCode,isp,org`);
  if (!res.ok) throw new Error(`ip-api.com respondió ${res.status}`);
  const data = await res.json();
  if (data.status !== 'success') throw new Error(`ip-api.com: ${data.message || 'sin éxito'}`);
  return { ciudad: data.city || null, region: data.regionName || null, pais: data.country || null, paisCodigo: data.countryCode || null, institucion: data.isp || data.org || null };
}

async function viaIpWhoIs(ip) {
  const res = await fetchConTimeout(`https://ipwho.is/${encodeURIComponent(ip)}`);
  if (!res.ok) throw new Error(`ipwho.is respondió ${res.status}`);
  const data = await res.json();
  if (!data.success) throw new Error(`ipwho.is: ${data.message || 'sin éxito'}`);
  return { ciudad: data.city || null, region: data.region || null, pais: data.country || null, paisCodigo: data.country_code || null, institucion: data.connection?.isp || data.connection?.org || null };
}

// último recurso, rechaza tráfico de servidores compartidos seguido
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
