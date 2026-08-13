async function parseErr(res, fallback) {
  const err = await res.json().catch(() => ({}));
  const e = new Error(err.error || fallback);
  e.code = err.code;
  return e;
}

export const guiasDespachoService = {
  async listar() {
    const res = await fetch('/api/guias-despacho');
    if (!res.ok) throw await parseErr(res, 'Error al obtener las guías a chequear');
    return res.json();
  },
  async obtener(id) {
    const res = await fetch(`/api/guias-despacho/${id}`);
    if (!res.ok) throw await parseErr(res, 'Error al obtener la guía');
    return res.json();
  },
  async subir({ nombreArchivo, data, plNombreArchivo, plData }) {
    const res = await fetch('/api/guias-despacho', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombreArchivo, data, plNombreArchivo, plData }),
    });
    if (!res.ok) throw await parseErr(res, 'Error al subir la guía');
    return res.json();
  },
  async actualizarDatos(id, cambios) {
    const res = await fetch(`/api/guias-despacho/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) throw await parseErr(res, 'Error al guardar los datos de la guía');
    return res.json();
  },
  async eliminar(id) {
    const res = await fetch(`/api/guias-despacho/${id}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'Error al eliminar la guía');
    return res.json();
  },
  async tomar(id) {
    const res = await fetch(`/api/guias-despacho/${id}/tomar`, { method: 'POST' });
    if (!res.ok) throw await parseErr(res, 'Error al tomar la guía');
    return res.json();
  },
  async finalizar(id) {
    const res = await fetch(`/api/guias-despacho/${id}/finalizar`, { method: 'POST' });
    if (!res.ok) throw await parseErr(res, 'Error al finalizar el chequeo');
    return res.json();
  },
  async agregarItem(guiaId, item) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    if (!res.ok) throw await parseErr(res, 'Error al agregar el material');
    return res.json();
  },
  async actualizarItem(guiaId, itemId, cambios) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/items/${itemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) throw await parseErr(res, 'Error al actualizar el material');
    return res.json();
  },
  async eliminarItem(guiaId, itemId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/items/${itemId}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'Error al eliminar el material');
    return res.json();
  },
  async agregarNumero(guiaId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/numeros`, { method: 'POST' });
    if (!res.ok) throw await parseErr(res, 'Error al agregar el N° de guía adicional');
    return res.json();
  },
  async actualizarNumero(guiaId, numeroId, cambios) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/numeros/${numeroId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) throw await parseErr(res, 'Error al actualizar el N° de guía adicional');
    return res.json();
  },
  async eliminarNumero(guiaId, numeroId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/numeros/${numeroId}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'Error al eliminar el N° de guía adicional');
    return res.json();
  },
  async agregarMaterial(guiaId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/materiales`, { method: 'POST' });
    if (!res.ok) throw await parseErr(res, 'Error al agregar el material adicional');
    return res.json();
  },
  async actualizarMaterial(guiaId, materialId, cambios) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/materiales/${materialId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) throw await parseErr(res, 'Error al actualizar el material adicional');
    return res.json();
  },
  async eliminarMaterial(guiaId, materialId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/materiales/${materialId}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'Error al eliminar el material adicional');
    return res.json();
  },
};
