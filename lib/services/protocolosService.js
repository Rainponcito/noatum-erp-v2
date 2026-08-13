async function handle(res) {
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let err = {};
    try {
      err = raw ? JSON.parse(raw) : {};
    } catch {
      err = { error: raw };
    }
    const error = new Error(err.error || `Error del servidor (${res.status})`);
    // `code` (y otros extras como `puedeForzar`) viajan aparte del mensaje
    // para que el frontend pueda reaccionar a un error puntual (ej.
    // CALIBRACION_VENCIDA) sin parsear el texto.
    Object.assign(error, err);
    throw error;
  }
  return res.json();
}

export const protocolosService = {
  crear(itemId) {
    return fetch('/api/protocolos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId }),
    }).then(handle);
  },
  obtener(id) {
    return fetch(`/api/protocolos/${id}`).then(handle);
  },
  listar({ itemId, estado } = {}) {
    const params = new URLSearchParams();
    if (itemId) params.set('itemId', itemId);
    if (estado) params.set('estado', Array.isArray(estado) ? estado.join(',') : estado);
    return fetch(`/api/protocolos?${params.toString()}`).then(handle);
  },
  guardar(id, payload) {
    return fetch(`/api/protocolos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(handle);
  },
  finalizar(id, { forzarCalibracionVencida = false } = {}) {
    return fetch(`/api/protocolos/${id}/finalizar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forzarCalibracionVencida }),
    }).then(handle);
  },
  reabrir(id, motivo) {
    return fetch(`/api/protocolos/${id}/reabrir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo }),
    }).then(handle);
  },
  editarNumero(id, numeroNuevo, motivo) {
    return fetch(`/api/protocolos/${id}/numero`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numeroNuevo, motivo }),
    }).then(handle);
  },
  subirEvidencia(id, { categoria, actividadId, data, nombreArchivo }) {
    return fetch(`/api/protocolos/${id}/evidencias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoria, actividadId, data, nombreArchivo }),
    }).then(handle);
  },
  eliminarEvidencia(protocoloId, evidenciaId) {
    return fetch(`/api/protocolos/${protocoloId}/evidencias?evidenciaId=${evidenciaId}`, { method: 'DELETE' }).then(handle);
  },
  guardarFirma(id, { rol, nombre, fecha, data }) {
    return fetch(`/api/protocolos/${id}/firmas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rol, nombre, fecha, data }),
    }).then(handle);
  },
  borrarFirma(id, rol) {
    return fetch(`/api/protocolos/${id}/firmas?rol=${encodeURIComponent(rol)}`, { method: 'DELETE' }).then(handle);
  },
  listarPdfs(id) {
    return fetch(`/api/protocolos/${id}/pdf`).then(handle);
  },
  generarPdf(id) {
    return fetch(`/api/protocolos/${id}/pdf`, { method: 'POST' }).then(handle);
  },
  eliminarPdf(id, pdfId) {
    return fetch(`/api/protocolos/${id}/pdf?pdfId=${pdfId}`, { method: 'DELETE' }).then(handle);
  },
  historialCorreo(id) {
    return fetch(`/api/protocolos/${id}/correo`).then(handle);
  },
  enviarCorreo(id, { destinatarios, cc, asunto }) {
    return fetch(`/api/protocolos/${id}/correo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinatarios, cc, asunto }),
    }).then(handle);
  },
  eliminarHistorialCorreo(id, historialId) {
    return fetch(`/api/protocolos/${id}/correo?historialId=${historialId}`, { method: 'DELETE' }).then(handle);
  },
  historialGeneral({ limit } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit);
    return fetch(`/api/protocolos/historial?${params.toString()}`).then(handle);
  },
};
