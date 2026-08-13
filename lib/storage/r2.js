import crypto from 'node:crypto';

// Cliente mínimo para subir archivos a Cloudflare R2 usando su API
// compatible con S3, firmando cada request con AWS Signature Version 4.
//
// No depende de aws-sdk ni de ningún paquete externo (solo usa el módulo
// nativo `node:crypto` y `fetch`), para no requerir instalar dependencias
// nuevas. La lógica de firma está verificada contra los vectores de
// prueba oficiales de AWS (GET y PUT Object) publicados en
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
//
// Documentación de R2 (API S3): https://developers.cloudflare.com/r2/api/s3/

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// AWS exige codificar todo byte que no sea A-Z a-z 0-9 - . _ ~ (incluso
// caracteres que en una URI normal serían válidos sin codificar).
function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function encodeObjectKey(key) {
  return key
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
}

function getSignatureKey(secretKey, dateStamp, region, service) {
  const kDate = hmac('AWS4' + secretKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;

  const missing = [];
  if (!accountId) missing.push('R2_ACCOUNT_ID');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!bucket) missing.push('R2_BUCKET_NAME');
  if (!publicUrl) missing.push('R2_PUBLIC_URL');

  if (missing.length) {
    throw new Error(
      `Cloudflare R2 no está configurado. Faltan variables de entorno: ${missing.join(', ')}. ` +
      'Agrégalas en .env.local (ver .env.example). Las credenciales se generan en el ' +
      'dashboard de Cloudflare → R2 → Overview → Manage API Tokens; el bucket público ' +
      'se configura en R2 → tu bucket → Settings → Public Access.'
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

/**
 * Sube un Buffer a Cloudflare R2 mediante su API S3 (PutObject firmado con
 * SigV4) y devuelve la URL pública final del objeto.
 *
 * @param {Buffer} buffer - contenido del archivo
 * @param {string} key - ruta/clave del objeto dentro del bucket, ej. "movimiento/MV-0001/0_123.jpeg"
 * @param {string} contentType - MIME type, ej. "image/jpeg"
 * @returns {Promise<string>} URL pública del archivo subido
 */
export async function uploadToR2(buffer, key, contentType) {
  const { accountId, accessKeyId, secretAccessKey, bucket, publicUrl } = getR2Config();

  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodeObjectKey(key)}`;
  const payloadHash = sha256Hex(buffer);
  const resolvedContentType = contentType || 'application/octet-stream';

  const headersToSign = {
    'content-type': resolvedContentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  const signedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headersToSign[name]}\n`).join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '', // sin query string
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signature = hmac(signingKey, stringToSign).toString('hex');

  const authorizationHeader =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': resolvedContentType,
      'X-Amz-Content-Sha256': payloadHash,
      'X-Amz-Date': amzDate,
      Authorization: authorizationHeader,
    },
    body: new Uint8Array(buffer),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Error al subir archivo a Cloudflare R2 (HTTP ${response.status} en key "${key}"): ${errorText}`
    );
  }

  const base = publicUrl.replace(/\/+$/, '');
  return `${base}/${encodeObjectKey(key)}`;
}

/**
 * Borra un objeto de Cloudflare R2 mediante su API S3 (DeleteObject firmado con SigV4).
 *
 * @param {string} key - ruta/clave del objeto dentro del bucket, ej. "movimiento/MV-0001/0_123.jpeg"
 */
export async function deleteFromR2(key) {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();

  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodeObjectKey(key)}`;
  const payloadHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'; // hash de string vacío

  const headersToSign = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  const signedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headersToSign[name]}\n`).join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalRequest = [
    'DELETE',
    canonicalUri,
    '', // sin query string
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signature = hmac(signingKey, stringToSign).toString('hex');

  const authorizationHeader =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}`;

  const response = await fetch(url, {
    method: 'DELETE',
    headers: {
      'X-Amz-Content-Sha256': payloadHash,
      'X-Amz-Date': amzDate,
      Authorization: authorizationHeader,
    },
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Error al borrar archivo en Cloudflare R2 (HTTP ${response.status} en key "${key}"): ${errorText}`
    );
  }
}

/**
 * Genera una URL firmada de lectura para un objeto de Cloudflare R2 usando AWS SigV4.
 * La URL expira por defecto en 10 minutos (600 segundos).
 *
 * @param {string} key - ruta/clave del objeto dentro del bucket, ej. "movimiento/MV-0001/0_123.jpeg"
 * @param {number} expiresIn - tiempo de expiración en segundos (por defecto 600)
 * @returns {Promise<string>} URL firmada de lectura temporal
 */
export async function getSignedReadUrl(key, expiresIn = 600) {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();

  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  // Construir parámetros de query requeridos para presigned URL
  const queryParams = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  };

  // Ordenar alfabéticamente
  const sortedKeys = Object.keys(queryParams).sort();
  const canonicalQueryString = sortedKeys
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(queryParams[k])}`)
    .join('&');

  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodeObjectKey(key)}`;

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD'; // Requerido para URLs pre-firmadas

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signature = hmac(signingKey, stringToSign).toString('hex');

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

export function getPublicObjectUrl(key) {
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!publicUrl || !key) return null;
  const base = publicUrl.replace(/\/+$/, '');
  return `${base}/${encodeObjectKey(key)}`;
}



/**
 * Descarga un objeto de Cloudflare R2 (GetObject firmado con SigV4) y
 * devuelve sus bytes crudos. Se usa para embeber fotos de evidencia y
 * firmas directamente en el PDF generado en el servidor — pdf-lib necesita
 * el Buffer real de la imagen, no una URL.
 *
 * @param {string} key - ruta/clave del objeto dentro del bucket
 * @returns {Promise<{buffer: Buffer, contentType: string} | null>} null si el objeto no existe (404)
 */
export async function getObjectBuffer(key) {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();

  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodeObjectKey(key)}`;
  const payloadHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'; // hash de string vacío

  const headersToSign = { host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const signedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headersToSign[name]}\n`).join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalRequest = ['GET', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const signingKey = getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signature = hmac(signingKey, stringToSign).toString('hex');

  const authorizationHeader =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'X-Amz-Content-Sha256': payloadHash,
      'X-Amz-Date': amzDate,
      Authorization: authorizationHeader,
    },
  });

  if (response.status === 404) return null;
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Error al leer archivo de Cloudflare R2 (HTTP ${response.status} en key "${key}"): ${errorText}`
    );
  }

  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const arrayBuffer = await response.arrayBuffer();
  return { buffer: Buffer.from(arrayBuffer), contentType };
}

/**
 * Convierte un data URL (data:image/jpeg;base64,....) en Buffer + metadata.
 * Devuelve null si el string no es un data URL válido.
 */
export function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const matches = dataUrl.match(/^data:([A-Za-z0-9-+\/.]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) return null;
  const mimeType = matches[1];
  const buffer = Buffer.from(matches[2], 'base64');
  return { mimeType, buffer };
}
