import crypto from 'node:crypto';

// cliente mínimo para R2 (API S3) firmando con SigV4 a mano, sin aws-sdk.
// probado contra los test vectors de AWS para GET/PUT Object.
// docs R2: https://developers.cloudflare.com/r2/api/s3/

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// AWS exige codificar todo lo que no sea A-Z a-z 0-9 - . _ ~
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

// PutObject firmado con SigV4, devuelve la URL pública final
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

// DeleteObject firmado con SigV4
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

// URL firmada de lectura, expira en 10 min por defecto
export async function getSignedReadUrl(key, expiresIn = 600) {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();

  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  };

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



// GetObject firmado con SigV4. Se usa para meter fotos/firmas en el PDF del
// servidor, pdf-lib pide el Buffer real, no sirve pasarle una URL. null si no existe.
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

// data:image/jpeg;base64,... -> Buffer + mime. null si no matchea
export function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const matches = dataUrl.match(/^data:([A-Za-z0-9-+\/.]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) return null;
  const mimeType = matches[1];
  const buffer = Buffer.from(matches[2], 'base64');
  return { mimeType, buffer };
}
