'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { PackageSearch, History, Search, MoveRight, MapPin, X, Satellite, Crosshair, Pencil, Save, Undo2, RotateCcw, Plus, Tag, Trash2, Compass, Navigation } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import EmptyState from '@/components/ui/EmptyState';
import Field from '@/components/ui/Field';
import Select from '@/components/ui/Select';
import TextArea from '@/components/ui/TextArea';
import TextInput from '@/components/ui/TextInput';
import SearchInput from '@/components/ui/SearchInput';
import Table, { THead, TBody } from '@/components/ui/Table';
import { GROUP_COLORS, VIEWBOX, zoneCentroid, getZoneByKey, zoneCells, parseUbicacion, parsePoints, serializePoints } from '@/lib/warehouseZones';
import { PAINT_PALETTE } from '@/lib/constants';
import { metersToMapRadius, haversineMeters, scoreZonesFromGpsPolygons, ZONE_SCORE_MAX, mapNorthBearingDeg } from '@/lib/geo/affineTransform';
import { displayNoatumCode } from '@/lib/helpers';
import { mapaBodegaService } from '@/lib/services/mapaBodegaService';
import { usePresenceContext } from '@/lib/context/PresenceContext';
import { useLiveLocation } from '@/lib/context/LiveLocationContext';
import { useDeviceHeading } from '@/lib/hooks/useDeviceHeading';
import LiveLocationBadge from '@/components/business/LiveLocationBadge';
import { hasAdminAccess } from '@/lib/permissions';

function normalizedUbicacion(item) {
  return String(item?.ubicacion || '').trim().toUpperCase();
}

function formatUbicacion(value) {
  const { zoneKey, cellIndex } = parseUbicacion(value);
  if (!zoneKey) return 'Sin definir';
  return cellIndex ? `${zoneKey} · Celda ${cellIndex}` : zoneKey;
}

// Posiciones relativas para no apilar los puntitos exactamente uno sobre
// otro cuando hay varias personas marcadas en la misma zona.
const DOT_OFFSETS = [
  { dx: 0, dy: 0 }, { dx: -22, dy: -14 }, { dx: 22, dy: -14 }, { dx: -22, dy: 14 }, { dx: 22, dy: 14 },
  { dx: -40, dy: 0 }, { dx: 40, dy: 0 }, { dx: 0, dy: -34 }, { dx: 0, dy: 34 },
];

// Mismo bote de pintura que ya se usa en Materiales/Preservación/
// Historial (ver lib/constants.js) — un material pintado ahí llega con
// item.paintColor ya resuelto (mismo dato, mismo canal de Realtime), así
// que acá solo hace falta pintar la fila igual, sin guardar nada nuevo.
const PAINT_ROW_CLASS = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c.rowClass]));
const PAINT_SWATCH = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c.swatch]));

// Mapa clickeable de la bodega (plano vectorial propio, sin foto) +
// flujo de "cambiar ubicación" de materiales (Fase 1) + capa de personas
// marcada a mano (Fase 2 del plan aprobado): cada quien toca el patio
// donde está parado y su punto aparece al instante para todos, vía el
// mismo canal de Presence que ya usa el indicador de "conectados" del
// Header (ver lib/context/PresenceContext.jsx). El punto que se mueve
// solo con GPS es la Fase 3, todavía pendiente — necesita que un admin
// calibre el mapa parándose en unos puntos de referencia reales de la
// bodega primero (ver bodega_gps_referencias).
export default function MapaBodegaView({ user, statuses, showToast }) {
  const items = useMemo(() => (statuses || []).map((s) => s.item).filter(Boolean), [statuses]);
  const { online, updatePresence } = usePresenceContext();
  const [markMode, setMarkMode] = useState(false);
  // null = cerrado. { zoneKey } — zoneKey=null es el selector global
  // ("Cambiar ubicación" del header, con buscador sobre todos los
  // materiales); zoneKey='P1-A' es el panel de una zona puntual del mapa.
  const [relocateScope, setRelocateScope] = useState(null);
  const [historialOpen, setHistorialOpen] = useState(false);
  const [calibracionOpen, setCalibracionOpen] = useState(false);
  const [trazarOpen, setTrazarOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);

  // GPS en vivo + calibración: vive en LiveLocationContext (a nivel de
  // app) para que Recepción/Chequeo/Despacho/Cambio de ubicación puedan
  // mostrar "en qué patio estás" y prender el GPS sin pasar por acá —
  // este mapa es un consumidor más de ese mismo contexto, no el dueño.
  const {
    gpsActive, toggleGps, transform, calibratedCount, gpsRefs, refreshGpsRefs,
    zonePolygons, refreshZonePolygons, tracedZoneCount, effectiveZones, refreshZonas, myZone,
    myGpsAccuracy, myGpsWeakSignal, myLiveLocation,
  } = useLiveLocation();

  const materialZoneKeys = useMemo(() => effectiveZones.filter((z) => z.kind === 'material').map((z) => z.key), [effectiveZones]);

  const handleToggleGps = useCallback(() => {
    toggleGps((msg) => showToast?.(msg, 'error'));
  }, [toggleGps, showToast]);

  // Editor del plano (admin-only): crear/renombrar/borrar patios y
  // arrastrar vértices/mover un patio entero directamente en el mapa, en
  // vez de tener que pedir que se ajusten coordenadas a mano en el
  // código cada vez que el layout real de la bodega cambia. `draftZones`
  // guarda SOLO los cambios de forma sin guardar de esta sesión — hasta
  // que se aprieta "Guardar", el resto de la app (incluida la
  // resolución de zona por GPS en LiveLocationContext) sigue viendo la
  // última forma guardada. `newZonesMeta` guarda los patios creados en
  // esta sesión que todavía no se guardaron (su nombre/grupo/tipo, para
  // poder dibujarlos ya mismo y crearlos de verdad recién al guardar).
  const svgRef = useRef(null);
  const dragRef = useRef(null); // { zoneKey, mode: 'vertex'|'move', vertexIndex, basePoints, startX, startY }
  const [editMode, setEditMode] = useState(false);
  const [draftZones, setDraftZones] = useState({});
  const [newZonesMeta, setNewZonesMeta] = useState({}); // { [zoneKey]: { label, group, kind } }
  const [savingMapa, setSavingMapa] = useState(false);
  const [selectedEditZone, setSelectedEditZone] = useState('');
  const [resettingZone, setResettingZone] = useState(false);
  const [deletingZone, setDeletingZone] = useState(false);
  const [confirmDeleteZone, setConfirmDeleteZone] = useState(false);
  const [nuevaZonaOpen, setNuevaZonaOpen] = useState(false);
  const [renombrarZonaOpen, setRenombrarZonaOpen] = useState(false);

  // Modo brújula: rota el plano según hacia dónde está mirando la
  // persona (estilo juego/GPS de auto) en vez de quedar siempre fijo con
  // "arriba" apuntando a lo que sea que el plano dibujado considere
  // arriba. Necesita: el sensor de orientación del celular (heading) +
  // saber hacia dónde apunta el norte real DENTRO del plano dibujado
  // (mapNorthBearingDeg, sale de la misma calibración GPS que ya usa el
  // punto en vivo) + la posición propia en el plano, para rotar
  // alrededor de uno mismo y no del centro del mapa.
  const { heading, start: startHeading, stop: stopHeading } = useDeviceHeading();
  const [compassMode, setCompassMode] = useState(false);
  const northBearing = useMemo(() => mapNorthBearingDeg(transform), [transform]);

  const handleToggleCompass = useCallback(async () => {
    if (compassMode) {
      stopHeading();
      setCompassMode(false);
      return;
    }
    if (editMode) {
      showToast?.('Sal de "Editar mapa" primero — la brújula y el editor no se pueden usar juntos.', 'warning');
      return;
    }
    const res = await startHeading();
    if (!res.ok) {
      showToast?.(res.reason || 'No se pudo activar la brújula.', 'error');
      return;
    }
    setCompassMode(true);
  }, [compassMode, editMode, startHeading, stopHeading, showToast]);

  // Si entran a editar el plano con la brújula prendida, se apaga sola
  // — arrastrar vértices con el mapa rotado calcularía mal la posición
  // (el clic se convierte a coordenadas del plano asumiendo que no hay
  // ninguna rotación de por medio).
  useEffect(() => {
    if (editMode && compassMode) {
      stopHeading();
      setCompassMode(false);
    }
  }, [editMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopHeading(), [stopHeading]);

  // El giro se aplica con CSS `transition: transform ...` — si el ángulo
  // se recalculara siempre entre 0-360°, cada vez que la brújula dithera
  // cruzando esa frontera (ej. de 359° a 1°) el navegador anima por el
  // camino LARGO (casi 360° de golpe) en vez del corto, y se ve como el
  // mapa temblando/tironeando en vez de girar suave. Por eso se guarda un
  // ángulo continuo (sin envolver) en un ref, y en cada lectura nueva se
  // le suma solo la diferencia más corta hacia el ángulo objetivo.
  const unwrapAngle = (prevRef, targetMod360) => {
    const prev = prevRef.current;
    const prevMod = ((prev % 360) + 360) % 360;
    let diff = targetMod360 - prevMod;
    if (diff > 180) diff -= 360;
    else if (diff < -180) diff += 360;
    const next = prev + diff;
    prevRef.current = next;
    return next;
  };

  const rotationDegRef = useRef(0);
  const rotationDeg = useMemo(() => {
    if (!compassMode || heading == null || northBearing == null) {
      rotationDegRef.current = 0;
      return 0;
    }
    const target = ((-(heading + northBearing) % 360) + 360) % 360;
    return unwrapAngle(rotationDegRef, target);
  }, [compassMode, heading, northBearing]);

  // La flechita de norte fijo (no rota con el mapa) apunta hacia dónde
  // queda el norte real EN LA PANTALLA en cada momento — así, aunque el
  // plano gire, siempre hay una referencia fija de orientación.
  const northArrowDegRef = useRef(0);
  const northArrowDeg = useMemo(() => {
    if (heading == null) {
      northArrowDegRef.current = 0;
      return 0;
    }
    const target = ((360 - heading) % 360 + 360) % 360;
    return unwrapAngle(northArrowDegRef, target);
  }, [heading]);

  // Punto de la pantalla alrededor del cual gira el mapa (el "yo" del
  // giro). El GPS manda una lectura nueva cada ~1.2s aunque la persona
  // esté PARADA (ver GPS_MIN_INTERVAL_MS/GPS_MIN_DISTANCE_M en
  // LiveLocationContext — el filtro de ahí solo frena lecturas que sean
  // CERCANAS EN TIEMPO Y EN DISTANCIA a la vez, así que pasado ese
  // intervalo igual llega una lectura nueva aunque no te hayas movido),
  // y esa lectura trae ruido normal del GPS de uno o varios metros. Si
  // el punto de giro se recalculara con cada lectura, el mapa entero
  // "temblaba"/"saltaba" cada 1.2s aunque nadie se moviera ni girara —
  // por eso solo se recentra cuando la persona caminó una distancia real
  // (>4m), no con cada lectura ruidosa.
  const rotationOriginBasisRef = useRef(null); // { lat, lng }
  const [rotationOriginPct, setRotationOriginPct] = useState({ x: 50, y: 50 });
  useEffect(() => {
    if (!myLiveLocation || !Number.isFinite(myLiveLocation.mapX) || !Number.isFinite(myLiveLocation.mapY)) return;
    const basis = rotationOriginBasisRef.current;
    const moved = !basis || !Number.isFinite(myLiveLocation.lat) || !Number.isFinite(myLiveLocation.lng)
      || haversineMeters(myLiveLocation.lat, myLiveLocation.lng, basis.lat, basis.lng) > 4;
    if (!moved) return;
    rotationOriginBasisRef.current = { lat: myLiveLocation.lat, lng: myLiveLocation.lng };
    setRotationOriginPct({ x: (myLiveLocation.mapX / VIEWBOX.width) * 100, y: (myLiveLocation.mapY / VIEWBOX.height) * 100 });
  }, [myLiveLocation]);

  const renderZones = useMemo(() => {
    const extra = Object.entries(newZonesMeta)
      .filter(([key]) => !effectiveZones.some((z) => z.key === key))
      .map(([key, meta]) => ({ key, label: meta.label, descripcion: '', group: meta.group, kind: meta.kind, points: serializePoints(draftZones[key] || []) }));
    return [...effectiveZones, ...extra];
  }, [effectiveZones, newZonesMeta, draftZones]);

  const zoneCellsByKey = useMemo(
    () => Object.fromEntries(renderZones.filter((z) => z.kind === 'material').map((z) => [z.key, zoneCells(z)])),
    [renderZones]
  );

  const pointerToViewBox = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEWBOX.width,
      y: ((e.clientY - rect.top) / rect.height) * VIEWBOX.height,
    };
  }, []);

  const zonePointsArr = useCallback(
    (zoneKey) => draftZones[zoneKey] || parsePoints((renderZones.find((z) => z.key === zoneKey) || {}).points || ''),
    [draftZones, renderZones]
  );

  const beginDrag = useCallback((e, zoneKey, mode, vertexIndex = null) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = pointerToViewBox(e);
    dragRef.current = { zoneKey, mode, vertexIndex, basePoints: zonePointsArr(zoneKey), startX: x, startY: y };
  }, [pointerToViewBox, zonePointsArr]);

  // Agrega un vértice nuevo en el punto medio de un lado del patio (para
  // poder doblarlo en más de 4 esquinas) y arranca arrastrándolo de una,
  // en el mismo gesto — apretar y arrastrar el punto intermedio "estira"
  // ese lado en dos, como en cualquier editor de formas.
  const beginInsertVertexDrag = useCallback((e, zoneKey, afterIndex) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = pointerToViewBox(e);
    const base = zonePointsArr(zoneKey);
    const withNew = [...base.slice(0, afterIndex + 1), { x, y }, ...base.slice(afterIndex + 1)];
    setDraftZones((prev) => ({ ...prev, [zoneKey]: withNew }));
    dragRef.current = { zoneKey, mode: 'vertex', vertexIndex: afterIndex + 1, basePoints: withNew, startX: x, startY: y };
  }, [pointerToViewBox, zonePointsArr]);

  const handleDragMove = useCallback((e) => {
    const d = dragRef.current;
    if (!d || !(e.buttons & 1)) return;
    const { x, y } = pointerToViewBox(e);
    const next = d.mode === 'vertex'
      ? d.basePoints.map((p, i) => (i === d.vertexIndex ? { x, y } : p))
      : d.basePoints.map((p) => ({ x: p.x + (x - d.startX), y: p.y + (y - d.startY) }));
    setDraftZones((prev) => ({ ...prev, [d.zoneKey]: next }));
  }, [pointerToViewBox]);

  const endDrag = useCallback(() => { dragRef.current = null; }, []);

  const handleToggleEditMode = () => {
    if (editMode && (Object.keys(draftZones).length > 0 || Object.keys(newZonesMeta).length > 0)) {
      showToast?.('Cambios sin guardar descartados.', 'warning');
    }
    setDraftZones({});
    setNewZonesMeta({});
    setSelectedEditZone('');
    setEditMode((v) => !v);
  };

  const handleDescartarCambiosMapa = () => {
    setDraftZones({});
    setNewZonesMeta({});
  };

  const handleGuardarCambiosMapa = async () => {
    const changedKeys = Object.keys(draftZones);
    if (changedKeys.length === 0) return;
    setSavingMapa(true);
    try {
      for (const zoneKey of changedKeys) {
        const pts = serializePoints(draftZones[zoneKey]);
        const meta = newZonesMeta[zoneKey];
        if (meta) {
          await mapaBodegaService.crearZona({ zoneKey, label: meta.label, group: meta.group, kind: meta.kind, points: pts });
        } else {
          await mapaBodegaService.guardarFormaZona(zoneKey, pts);
        }
      }
      showToast?.(`${changedKeys.length} patio(s) guardado(s).`, 'success');
      setDraftZones({});
      setNewZonesMeta({});
      await refreshZonas();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSavingMapa(false);
    }
  };

  const handleConfirmNuevaZona = ({ zoneKey, label, group, kind }) => {
    const cx = VIEWBOX.width / 2;
    const cy = VIEWBOX.height / 2;
    const size = 140;
    setDraftZones((prev) => ({
      ...prev,
      [zoneKey]: [
        { x: cx - size, y: cy - size }, { x: cx + size, y: cy - size },
        { x: cx + size, y: cy + size }, { x: cx - size, y: cy + size },
      ],
    }));
    setNewZonesMeta((prev) => ({ ...prev, [zoneKey]: { label, group, kind } }));
    setSelectedEditZone(zoneKey);
    setNuevaZonaOpen(false);
    showToast?.(`"${zoneKey}" agregado — arrástralo a su lugar y presiona Guardar.`, 'success');
  };

  const handleRestablecerZona = async () => {
    if (!selectedEditZone) return;
    setResettingZone(true);
    try {
      await mapaBodegaService.restablecerZona(selectedEditZone);
      showToast?.(`"${selectedEditZone}" restablecido a su forma original.`, 'success');
      setDraftZones((prev) => {
        if (!(selectedEditZone in prev)) return prev;
        const next = { ...prev };
        delete next[selectedEditZone];
        return next;
      });
      await refreshZonas();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setResettingZone(false);
    }
  };

  const handleConfirmRenombrarZona = async ({ newKey, label }) => {
    const oldKey = selectedEditZone;
    try {
      await mapaBodegaService.renombrarZona(oldKey, { newKey, label });
      showToast?.(`"${oldKey}" ahora es "${newKey}".`, 'success');
      setDraftZones((prev) => {
        if (!(oldKey in prev)) return prev;
        const next = { ...prev };
        delete next[oldKey];
        return next;
      });
      setRenombrarZonaOpen(false);
      setSelectedEditZone(newKey);
      await refreshZonas();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleEliminarZona = async () => {
    if (!selectedEditZone) return;
    setDeletingZone(true);
    try {
      if (newZonesMeta[selectedEditZone]) {
        // Todavía no se guardó de verdad — borrarlo es solo descartarlo localmente.
        setNewZonesMeta((prev) => { const next = { ...prev }; delete next[selectedEditZone]; return next; });
      } else {
        await mapaBodegaService.eliminarZona(selectedEditZone);
        await refreshZonas();
      }
      // Cualquier cambio de forma sin guardar de este patio queda obsoleto
      // (recién creado y descartado, o borrado de verdad del servidor).
      setDraftZones((prev) => {
        if (!(selectedEditZone in prev)) return prev;
        const next = { ...prev };
        delete next[selectedEditZone];
        return next;
      });
      showToast?.(`"${selectedEditZone}" borrado.`, 'success');
      setSelectedEditZone('');
      setConfirmDeleteZone(false);
    } catch (err) {
      showToast?.(err.message, 'error');
      setConfirmDeleteZone(false);
    } finally {
      setDeletingZone(false);
    }
  };

  const peopleByZone = useMemo(() => {
    const map = {};
    for (const u of online) {
      if (!u.zone || !materialZoneKeys.includes(u.zone)) continue;
      if (u.source === 'gps' && Number.isFinite(u.mapX) && Number.isFinite(u.mapY)) continue; // se dibujan aparte, en su posición real
      if (!map[u.zone]) map[u.zone] = [];
      map[u.zone].push(u);
    }
    return map;
  }, [online, materialZoneKeys]);

  // El propio punto sale de myLiveLocation (estado local, actualizado
  // directo en cada lectura GPS) en vez de esperar a que vuelva por el
  // canal de Presence — la gente conectada sigue viendo tu punto vía
  // `online` normal, pero tu propia pantalla no depende de ese viaje de
  // ida y vuelta para verte a vos mismo moverte.
  const gpsPeople = useMemo(() => {
    const others = online.filter(
      (u) => u.username !== user?.username && u.source === 'gps' && Number.isFinite(u.mapX) && Number.isFinite(u.mapY)
    );
    if (myLiveLocation && Number.isFinite(myLiveLocation.mapX) && Number.isFinite(myLiveLocation.mapY)) {
      return [{ ...myLiveLocation, username: user?.username, name: user?.name }, ...others];
    }
    return others;
  }, [online, myLiveLocation, user?.username, user?.name]);

  const handleZoneClick = useCallback((zoneKey) => {
    if (markMode) {
      updatePresence({ zone: zoneKey, source: 'manual', lat: null, lng: null, mapX: null, mapY: null });
      setMarkMode(false);
      showToast?.(`Marcaste tu ubicación en ${zoneKey}.`, 'success');
      return;
    }
    setRelocateScope({ zoneKey });
  }, [markMode, updatePresence, showToast]);

  const zoneCounts = useMemo(() => {
    const counts = {};
    for (const it of items) {
      // Se cuenta por patio, no por celda — si no, el número que se ve
      // en el patio quedaría repartido/incompleto entre sus celdas.
      const { zoneKey: key } = parseUbicacion(normalizedUbicacion(it), materialZoneKeys);
      if (!key) continue;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [items, materialZoneKeys]);

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Bodega"
        title="Mapa de Bodega"
        subtitle="Ubicación de los materiales por patio y de quién está conectado ahora. Toca una zona para ver qué hay ahí o para moverla a otra."
        actions={
          <>
            <Button variant="secondary" icon={History} onClick={() => setHistorialOpen(true)}>
              Historial
            </Button>
            <Button variant="primary" icon={PackageSearch} onClick={() => setRelocateScope({ zoneKey: null })}>
              Cambiar ubicación
            </Button>
          </>
        }
      />

      <Card padding="p-3 sm:p-4" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300">
            <MapPin size={16} className={myZone ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'} />
            {myZone ? (
              <span>Tu ubicación: {myZone}</span>
            ) : gpsActive && myGpsWeakSignal ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                GPS activo — señal débil{Number.isFinite(myGpsAccuracy) ? ` (precisión ~${Math.round(myGpsAccuracy)}m)` : ''}, buscando mejor señal…
              </span>
            ) : gpsActive && Number.isFinite(myGpsAccuracy) ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                GPS activo (precisión ~{Math.round(myGpsAccuracy)}m) — estás fuera de los patios ya trazados/calibrados
              </span>
            ) : (
              <span className="text-slate-450 dark:text-slate-500 font-semibold">Ubicación no confirmada</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {markMode ? (
              <Button variant="warning" size="sm" icon={X} onClick={() => setMarkMode(false)}>
                Cancelar — toca tu patio actual
              </Button>
            ) : (
              <Button variant="secondary" size="sm" icon={MapPin} onClick={() => setMarkMode(true)}>
                {myZone ? 'Actualizar mi ubicación' : 'Marcar mi ubicación'}
              </Button>
            )}
            <Button
              variant={gpsActive ? 'confirm' : 'secondary'}
              size="sm"
              icon={Satellite}
              disabled={!transform && tracedZoneCount === 0}
              title={
                (!transform && tracedZoneCount === 0)
                  ? (calibratedCount < 3
                    ? 'Faltan puntos de calibración (o trazar al menos un patio caminando) — un administrador debe hacer una de las dos cosas.'
                    : 'Los puntos calibrados están muy juntos o alineados entre sí — hay que remarcarlos parado en lugares bien separados, o trazar los patios caminando en su lugar.')
                  : undefined
              }
              onClick={handleToggleGps}
            >
              {gpsActive ? 'GPS activo — tocar para detener' : 'Activar mi ubicación (GPS)'}
            </Button>
            <Button
              variant={compassMode ? 'confirm' : 'secondary'}
              size="sm"
              icon={Compass}
              disabled={editMode}
              title={editMode ? 'Sal de "Editar mapa" primero' : undefined}
              onClick={handleToggleCompass}
            >
              {compassMode ? 'Modo brújula activo — tocar para detener' : 'Modo brújula'}
            </Button>
            {hasAdminAccess(user?.role) && (
              <>
                <Button variant="secondary" size="sm" icon={Satellite} onClick={() => setTrazarOpen(true)}>
                  Trazar patios (GPS) ({tracedZoneCount}/{materialZoneKeys.length})
                </Button>
                <Button variant="ghost" size="sm" icon={Search} onClick={() => setDiagOpen(true)}>
                  Diagnóstico GPS
                </Button>
                <Button variant="ghost" size="sm" icon={Crosshair} onClick={() => setCalibracionOpen(true)}>
                  Calibrar por puntos ({calibratedCount}/{gpsRefs.length || 4})
                </Button>
                <Button variant={editMode ? 'confirm' : 'ghost'} size="sm" icon={Pencil} onClick={handleToggleEditMode}>
                  {editMode ? 'Editando mapa — tocar para salir' : 'Editar mapa'}
                </Button>
              </>
            )}
          </div>
        </div>

        {tracedZoneCount === 0 && calibratedCount >= 3 && !transform && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-xs font-semibold text-amber-800 dark:text-amber-300">
            Hay {calibratedCount} puntos marcados, pero quedaron demasiado juntos o en línea recta entre sí — con eso el mapa no puede calcular bien la posición.
            {hasAdminAccess(user?.role)
              ? ' Prueba en cambio "Trazar patios (GPS)" — caminando el borde real de cada patio en vez de marcar puntos sueltos suele ser más confiable.'
              : ' Pídele a un administrador que trace los patios caminando su borde real (más confiable que marcar puntos sueltos).'}
          </div>
        )}

        {editMode && (
          <div className="rounded-xl border border-blue-300 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/20 px-4 py-3 space-y-3">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">
              Arrastrá los puntos ámbar para cambiar la forma de un patio, o el círculo azul del centro para moverlo entero. Los cambios no se aplican para el resto hasta que aprietes "Guardar".
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setNuevaZonaOpen(true)}>
                Agregar patio
              </Button>
              <Select
                value={selectedEditZone}
                onChange={(e) => setSelectedEditZone(e.target.value)}
                options={renderZones.filter((z) => z.points).map((z) => z.key)}
                placeholder="Elige un patio para renombrar/borrar/restablecer…"
                className="min-w-[220px]"
              />
              <Button
                variant="secondary"
                size="sm"
                icon={Tag}
                disabled={!selectedEditZone || !!newZonesMeta[selectedEditZone]}
                title={newZonesMeta[selectedEditZone] ? 'Todavía no se guardó — guardalo primero para poder renombrarlo' : undefined}
                onClick={() => setRenombrarZonaOpen(true)}
              >
                Renombrar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                disabled={!selectedEditZone || !!newZonesMeta[selectedEditZone]}
                loading={resettingZone}
                onClick={handleRestablecerZona}
              >
                Restablecer forma original
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                disabled={!selectedEditZone}
                onClick={() => setConfirmDeleteZone(true)}
              >
                Eliminar
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-blue-200 dark:border-blue-500/20">
              <Button
                variant="ghost"
                size="sm"
                icon={Undo2}
                disabled={Object.keys(draftZones).length === 0}
                onClick={handleDescartarCambiosMapa}
              >
                Descartar cambios
              </Button>
              <Button
                variant="confirm"
                size="sm"
                icon={Save}
                disabled={Object.keys(draftZones).length === 0}
                loading={savingMapa}
                onClick={handleGuardarCambiosMapa}
              >
                Guardar {Object.keys(draftZones).length > 0 ? `(${Object.keys(draftZones).length})` : ''}
              </Button>
            </div>
          </div>
        )}

        <div className="relative">
          {compassMode && (
            <div
              className="absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 shadow-md"
              title="Norte real"
            >
              <Navigation
                className="h-6 w-6 text-red-600 dark:text-red-400"
                style={{ transform: `rotate(${northArrowDeg}deg)`, transition: 'transform 0.1s linear' }}
              />
            </div>
          )}
          <div
            className={`rounded-xl overflow-hidden ${markMode ? 'ring-2 ring-amber-400' : ''}`}
            style={{
              transform: compassMode ? `rotate(${rotationDeg}deg)` : undefined,
              transformOrigin: `${rotationOriginPct.x}% ${rotationOriginPct.y}%`,
              // Corta a propósito — el sensor de orientación (ver
              // useDeviceHeading) ya llega suavizado con su propio
              // filtro basado en tiempo real transcurrido; una
              // transición CSS larga encima de eso suma una SEGUNDA
              // capa de atraso, y quien gira rápido termina viendo el
              // mapa "atrasado" tratando de alcanzarlo. Esta transición
              // corta solo tapa el salto entre una lectura del sensor y
              // la siguiente, no agrega demora deliberada.
              transition: 'transform 0.1s linear',
            }}
          >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
            className="w-full h-auto select-none bg-slate-50 dark:bg-slate-950/60"
            role="img"
            aria-label="Mapa de la bodega"
          >
            {renderZones.filter((z) => z.points).map((zone) => {
              const isMaterial = zone.kind === 'material';
              const count = zoneCounts[zone.key] || 0;
              const people = peopleByZone[zone.key] || [];
              const draftPts = draftZones[zone.key];
              const pointsStr = draftPts ? serializePoints(draftPts) : zone.points;
              const centroid = draftPts
                ? { x: draftPts.reduce((s, p) => s + p.x, 0) / draftPts.length, y: draftPts.reduce((s, p) => s + p.y, 0) / draftPts.length }
                : zoneCentroid(zone);
              const colors = GROUP_COLORS[zone.group] || GROUP_COLORS.OTRO;
              return (
                <g key={zone.key}>
                  <polygon
                    points={pointsStr}
                    onClick={isMaterial && !editMode ? () => handleZoneClick(zone.key) : undefined}
                    className={isMaterial && !editMode ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}
                    fill={isMaterial ? (count > 0 ? colors.fill : colors.fillEmpty) : colors.fill}
                    stroke={editMode ? '#f59e0b' : colors.stroke}
                    strokeWidth={isMaterial ? 2.5 : 1.5}
                    strokeDasharray={editMode ? '5 3' : (isMaterial ? undefined : '6 4')}
                  >
                    {isMaterial && (
                      <title>{`${zone.key} — ${zone.descripcion} (${count} material${count === 1 ? '' : 'es'}${people.length ? `, ${people.length} persona(s)` : ''})`}</title>
                    )}
                  </polygon>
                  {editMode && (
                    <ZoneShapeEditor
                      zoneKey={zone.key}
                      points={draftPts || parsePoints(zone.points)}
                      centroid={centroid}
                      onDragStart={beginDrag}
                      onDragMove={handleDragMove}
                      onDragEnd={endDrag}
                      onInsertStart={beginInsertVertexDrag}
                    />
                  )}
                  {isMaterial && !editMode && <ZoneGridOverlay grid={zoneCellsByKey[zone.key]} color={colors.stroke} />}
                  <text
                    x={centroid.x}
                    y={centroid.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="pointer-events-none select-none"
                    fontSize={isMaterial ? 20 : 13}
                    fontWeight={800}
                    fill={colors.text}
                    style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
                  >
                    {zone.label}
                  </text>
                  {isMaterial && count > 0 && (
                    <text
                      x={centroid.x}
                      y={centroid.y + 24}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="pointer-events-none select-none"
                      fontSize={13}
                      fontWeight={700}
                      fill={colors.text}
                      style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
                    >
                      {count} material{count === 1 ? '' : 'es'}
                    </text>
                  )}
                  {people.map((p, i) => {
                    const off = DOT_OFFSETS[i] || DOT_OFFSETS[DOT_OFFSETS.length - 1];
                    const isMe = p.username === user?.username;
                    return (
                      <g key={p.username} transform={`translate(${centroid.x + off.dx}, ${centroid.y - 46 + off.dy})`} className="pointer-events-none">
                        <circle r={11} fill={isMe ? '#f59e0b' : '#2563eb'} stroke="#ffffff" strokeWidth={2.5} />
                        <text textAnchor="middle" dominantBaseline="middle" fontSize={10} fontWeight={800} fill="#ffffff">
                          {String(p.name || p.username || '?').slice(0, 1).toUpperCase()}
                        </text>
                        <title>{`${p.name || p.username}${isMe ? ' (tú)' : ''} — en ${zone.key}`}</title>
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {effectiveZones.filter((z) => z.kind === 'landmark' && z.marker).map((zone) => (
              <circle key={zone.key} cx={zone.marker.x} cy={zone.marker.y} r={8} fill={zone.markerColor || '#10b981'} stroke="#ffffff" strokeWidth={2}>
                <title>{zone.label}</title>
              </circle>
            ))}
            {gpsPeople.map((p) => {
              const isMe = p.username === user?.username;
              const stale = p.updatedAt && Date.now() - p.updatedAt > 60000;
              const color = isMe ? '#f59e0b' : '#2563eb';
              const accuracyR = transform ? metersToMapRadius(transform, p.lat, p.lng, p.accuracy) : 0;
              return (
                <g
                  key={p.username}
                  transform={`translate(${p.mapX}, ${p.mapY})`}
                  style={{ transition: 'transform 0.45s ease-out' }}
                  opacity={stale ? 0.45 : 1}
                >
                  {/* Círculo de incertidumbre GPS: representa el margen de error real (`accuracy`) a la escala del plano, no un adorno. */}
                  {accuracyR > 6 && (
                    <circle r={accuracyR} fill={color} fillOpacity={0.12} stroke={color} strokeOpacity={0.35} strokeWidth={1} />
                  )}
                  {!stale && (
                    <circle r={13} fill="none" stroke={color} strokeWidth={2} opacity={0.55}>
                      <animate attributeName="r" values="13;24;13" dur="2.2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.55;0;0.55" dur="2.2s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle r={13} fill={color} stroke="#ffffff" strokeWidth={2.5} />
                  <text textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={800} fill="#ffffff">
                    {String(p.name || p.username || '?').slice(0, 1).toUpperCase()}
                  </text>
                  <title>{`${p.name || p.username}${isMe ? ' (tú)' : ''} — GPS en vivo${p.zone ? `, cerca de ${p.zone}` : ' (en tránsito)'}${Number.isFinite(p.accuracy) ? ` · precisión ±${Math.round(p.accuracy)}m` : ''}${stale ? ' · desactualizado' : ''}`}</title>
                </g>
              );
            })}
          </svg>
          </div>
        </div>
        <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500 text-center">
          {markMode
            ? 'Toca el patio donde estás parado ahora para confirmar tu ubicación.'
            : 'Toca un patio de color para ver sus materiales o cambiarlos de lugar. Las zonas grises (Gasco, Syncore, Maniobras) son solo de referencia.'}
        </p>
      </Card>

      {relocateScope && (
        <RelocateModal
          scope={relocateScope}
          items={items}
          zones={effectiveZones}
          materialZoneKeys={materialZoneKeys}
          zoneCellsByKey={zoneCellsByKey}
          showToast={showToast}
          onClose={() => setRelocateScope(null)}
        />
      )}

      {historialOpen && <HistorialModal onClose={() => setHistorialOpen(false)} />}

      {calibracionOpen && (
        <CalibracionModal
          refs={gpsRefs}
          zones={effectiveZones}
          showToast={showToast}
          onSaved={refreshGpsRefs}
          onClose={() => setCalibracionOpen(false)}
        />
      )}

      {trazarOpen && (
        <TrazarZonaModal
          zonePolygons={zonePolygons}
          materialZoneKeys={materialZoneKeys}
          showToast={showToast}
          onSaved={refreshZonePolygons}
          onClose={() => setTrazarOpen(false)}
        />
      )}

      {diagOpen && (
        <DiagnosticoGpsModal
          zonePolygons={zonePolygons}
          showToast={showToast}
          onClose={() => setDiagOpen(false)}
        />
      )}

      {nuevaZonaOpen && (
        <NuevaZonaModal
          existingKeys={renderZones.filter((z) => z.points).map((z) => z.key)}
          onConfirm={handleConfirmNuevaZona}
          onClose={() => setNuevaZonaOpen(false)}
        />
      )}

      {renombrarZonaOpen && selectedEditZone && (
        <RenombrarZonaModal
          zone={renderZones.find((z) => z.key === selectedEditZone)}
          existingKeys={renderZones.filter((z) => z.points && z.key !== selectedEditZone).map((z) => z.key)}
          showToast={showToast}
          onConfirm={handleConfirmRenombrarZona}
          onClose={() => setRenombrarZonaOpen(false)}
        />
      )}

      <ConfirmDialog
        open={confirmDeleteZone}
        tone="danger"
        title={`Borrar "${selectedEditZone}"`}
        description={`Esto borra el patio "${selectedEditZone}" del mapa. Si todavía tiene materiales ubicados ahí, no se va a poder borrar hasta que los muevas a otro patio.`}
        confirmLabel="Borrar patio"
        loading={deletingZone}
        onConfirm={handleEliminarZona}
        onCancel={() => setConfirmDeleteZone(false)}
      />
    </div>
  );
}

// Líneas divisorias + números de celda dentro de un patio — solo
// visual, no clickeable (para no competir con el click del patio
// completo, que sigue abriendo "ver materiales / marcar ubicación").
function ZoneGridOverlay({ grid, color }) {
  if (!grid || grid.cells.length <= 1) return null;
  const { rows, cols, bounds } = grid;
  const cellW = (bounds.maxX - bounds.minX) / cols;
  const cellH = (bounds.maxY - bounds.minY) / rows;
  const lines = [];
  for (let c = 1; c < cols; c++) {
    const x = bounds.minX + c * cellW;
    lines.push(<line key={`v${c}`} x1={x} y1={bounds.minY} x2={x} y2={bounds.maxY} stroke={color} strokeWidth={1} strokeDasharray="3 3" opacity={0.45} />);
  }
  for (let r = 1; r < rows; r++) {
    const y = bounds.minY + r * cellH;
    lines.push(<line key={`h${r}`} x1={bounds.minX} y1={y} x2={bounds.maxX} y2={y} stroke={color} strokeWidth={1} strokeDasharray="3 3" opacity={0.45} />);
  }
  return (
    <g className="pointer-events-none select-none">
      {lines}
      {grid.cells.map((cell) => (
        <text key={cell.key} x={cell.cx} y={cell.cy} textAnchor="middle" dominantBaseline="middle" fontSize={9} fontWeight={700} fill={color} opacity={0.6}>
          {cell.index}
        </text>
      ))}
    </g>
  );
}

// Handles arrastrables para el editor de forma del mapa (admin-only):
// un círculo grande en el centro para mover el patio entero, y uno chico
// por cada vértice para redibujar su forma. Usa Pointer Capture — al
// apretar un handle, TODOS los eventos siguientes de ese dedo/mouse
// quedan enganchados a ese mismo elemento hasta soltar, así que no hace
// falta rastrear "cuál handle se está arrastrando" a mano ni escuchar
// eventos globales en el SVG.
function ZoneShapeEditor({ zoneKey, points, centroid, onDragStart, onDragMove, onDragEnd, onInsertStart }) {
  return (
    <g>
      {/* Puntos medios de cada lado — arrastrarlos agrega un vértice nuevo
          ahí mismo (para poder doblar el patio en más de 4 esquinas). Se
          dibujan primero para que, si quedan muy pegados a una esquina
          real, el vértice (dibujado después, encima) gane el toque. */}
      {points.map((p, i) => {
        const next = points[(i + 1) % points.length];
        const mx = (p.x + next.x) / 2;
        const my = (p.y + next.y) / 2;
        return (
          <circle
            key={`mid-${i}`}
            cx={mx}
            cy={my}
            r={9}
            fill="#ffffff"
            stroke="#f59e0b"
            strokeWidth={2.5}
            style={{ cursor: 'copy', touchAction: 'none' }}
            onPointerDown={(e) => onInsertStart(e, zoneKey, i)}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            onPointerCancel={onDragEnd}
          />
        );
      })}
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={14}
          fill="#f59e0b"
          stroke="#ffffff"
          strokeWidth={2.5}
          style={{ cursor: 'grab', touchAction: 'none' }}
          onPointerDown={(e) => onDragStart(e, zoneKey, 'vertex', i)}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        />
      ))}
      <circle
        cx={centroid.x}
        cy={centroid.y}
        r={12}
        fill="#2563eb"
        stroke="#ffffff"
        strokeWidth={2.5}
        style={{ cursor: 'move', touchAction: 'none' }}
        onPointerDown={(e) => onDragStart(e, zoneKey, 'move')}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
      />
    </g>
  );
}

// Selector visual de celda: una grilla clickeable con la misma forma
// (filas x columnas) que el patio real, para elegir dónde exactamente
// dentro de la zona queda el material — el "tocar el cuadro exacto"
// pedido en vez de una lista plana con 70+ opciones.
function CellPicker({ zoneKey, value, onChange, zoneCellsByKey }) {
  const grid = zoneCellsByKey[zoneKey];
  if (!grid || grid.cells.length <= 1) return null;
  return (
    <Field label="Celda dentro del patio" hint="Opcional — para ubicar el material con más detalle dentro de la zona.">
      <div className="flex flex-wrap items-start gap-3">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
            value === null
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:border-blue-400'
          }`}
        >
          Todo el patio
        </button>
        <div
          className="grid gap-1 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700"
          style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`, width: `${grid.cols * 40}px` }}
        >
          {grid.cells.map((cell) => (
            <button
              key={cell.key}
              type="button"
              onClick={() => onChange(cell.index)}
              title={`Celda ${cell.index}`}
              className={`aspect-square flex items-center justify-center text-xs font-bold border transition-colors ${
                value === cell.index
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-blue-400'
              }`}
            >
              {cell.index}
            </button>
          ))}
        </div>
      </div>
    </Field>
  );
}

function RelocateModal({ scope, items, zones, materialZoneKeys, zoneCellsByKey, showToast, onClose }) {
  const zone = scope.zoneKey ? getZoneByKey(scope.zoneKey, zones) : null;
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [destZone, setDestZone] = useState('');
  const [destCell, setDestCell] = useState(null);
  const [observaciones, setObservaciones] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const nuevaUbicacion = destZone ? (destCell ? `${destZone}-${destCell}` : destZone) : '';

  const scoped = useMemo(() => {
    if (!scope.zoneKey) return items;
    return items.filter((it) => parseUbicacion(normalizedUbicacion(it), materialZoneKeys).zoneKey === scope.zoneKey);
  }, [items, scope.zoneKey, materialZoneKeys]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((it) =>
      String(displayNoatumCode(it)).toLowerCase().includes(q) ||
      String(it.descripcion || '').toLowerCase().includes(q) ||
      String(it.proveedor || '').toLowerCase().includes(q)
    );
  }, [scoped, search]);

  const toggleOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const allVisibleSelected = filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id));
  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(filtered.map((it) => it.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filtered.map((it) => it.id)])));
    }
  };

  // Se incluye el propio patio como destino posible: con celdas, mover
  // "de P1-A a P1-A, celda 3" es un caso válido (reorganizar dentro del
  // mismo patio), no un no-op como antes.
  const destinationOptions = materialZoneKeys;

  const handleZoneChange = (e) => {
    setDestZone(e.target.value);
    setDestCell(null);
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const result = await mapaBodegaService.relocateItems(selectedIds, nuevaUbicacion, observaciones);
      const updatedCodes = (result.updated || []).map((u) => u.code);
      const omittedDetails = (result.omitted || []).map((o) => `${o.code} (${o.reason})`);
      const errorDetails = (result.errors || []).map((e) => `${e.code || e.id} (${e.reason})`);
      const summary = [];
      if (updatedCodes.length) summary.push(`Movidos a ${formatUbicacion(nuevaUbicacion)}: [${updatedCodes.join(', ')}]`);
      if (omittedDetails.length) summary.push(`Omitidos: [${omittedDetails.join(', ')}]`);
      if (errorDetails.length) summary.push(`Errores: [${errorDetails.join(', ')}]`);
      showToast?.(summary.join(' | ') || 'Cambio de ubicación procesado.', errorDetails.length ? 'warning' : 'success');
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="lg"
        title={zone ? `${zone.key} — ${zone.descripcion}` : 'Cambiar ubicación de materiales'}
        subtitle={zone ? `${scoped.length} material(es) en esta zona` : 'Busca los materiales que quieres mover y elige la zona de destino.'}
      >
        <div className="space-y-4">
          <LiveLocationBadge showToast={showToast} />
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            placeholder="Buscar por código, descripción o proveedor…"
          />

          {filtered.length === 0 ? (
            <EmptyState icon={PackageSearch} title="Sin materiales" subtitle={zone ? 'Esta zona no tiene materiales asignados todavía.' : 'No se encontraron materiales con esa búsqueda.'} />
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 sticky top-0">
                <button
                  type="button"
                  onClick={toggleAllVisible}
                  className="text-[11px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {allVisibleSelected ? 'Quitar selección' : 'Seleccionar visibles'}
                </button>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{selectedIds.length} seleccionado(s)</span>
              </div>
              {filtered.map((it) => (
                <label
                  key={it.id}
                  title={it.paintColor ? `Marcado con el bote de pintura: ${PAINT_PALETTE.find((c) => c.key === it.paintColor)?.label || it.paintColor}` : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 cursor-pointer ${
                    it.paintColor ? PAINT_ROW_CLASS[it.paintColor] || '' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(it.id)}
                    onChange={() => toggleOne(it.id)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
                  />
                  {/* Mismo círculo de color que el bote de pintura de
                      Materiales/Preservación/Historial — así se identifica
                      de un vistazo cuál está marcado y cuál no, sin
                      depender solo del tinte de fondo de la fila (más
                      difícil de notar en pantallas chicas o con poca luz). */}
                  {it.paintColor && (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/10"
                      style={{ backgroundColor: PAINT_SWATCH[it.paintColor] }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{displayNoatumCode(it)} — {it.descripcion}</p>
                    <p className="text-[11px] text-slate-450 dark:text-slate-500 truncate">
                      {it.proveedor || 'Sin proveedor'} · Ubicación actual: {formatUbicacion(it.ubicacion)}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          )}

          <Field label="Nueva ubicación" required>
            <Select
              value={destZone}
              onChange={handleZoneChange}
              options={destinationOptions}
              placeholder="Elige el patio/zona de destino…"
            />
          </Field>

          {destZone && <CellPicker zoneKey={destZone} value={destCell} onChange={setDestCell} zoneCellsByKey={zoneCellsByKey} />}

          <Field label="Observaciones" hint="Opcional">
            <TextArea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Ej: se movió a contenedor por reordenamiento de patio." />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button
              variant="primary"
              icon={MoveRight}
              disabled={selectedIds.length === 0 || !nuevaUbicacion}
              onClick={() => setConfirmOpen(true)}
            >
              Mover {selectedIds.length > 0 ? `${selectedIds.length} material(es)` : ''}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        tone="info"
        title="Confirmar cambio de ubicación"
        description={`Se moverán ${selectedIds.length} material(es) a ${formatUbicacion(nuevaUbicacion)}.${observaciones ? ` Observación: ${observaciones}` : ''}`}
        confirmLabel={`Mover ${selectedIds.length} material(es)`}
        loading={saving}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}

function HistorialModal({ onClose }) {
  const [historial, setHistorial] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await mapaBodegaService.getHistorial();
        if (!cancelled) setHistorial(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <Modal open onClose={onClose} size="xl" title="Historial de cambios de ubicación" subtitle="Últimos movimientos de materiales entre zonas, más reciente primero.">
      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">Cargando historial…</div>
      ) : error ? (
        <EmptyState icon={History} title="No se pudo cargar el historial" subtitle={error} />
      ) : historial.length === 0 ? (
        <EmptyState icon={History} title="Sin cambios registrados" subtitle="Los cambios de ubicación aparecerán aquí una vez que muevas algún material." />
      ) : (
        <Table maxH="480px">
          <THead>
            <tr>
              <th className="px-3 py-2.5 text-left border-r border-slate-200 dark:border-slate-800 w-36 font-sans">Fecha</th>
              <th className="px-3 py-2.5 text-left border-r border-slate-200 dark:border-slate-800 font-sans">Material</th>
              <th className="px-3 py-2.5 text-left border-r border-slate-200 dark:border-slate-800 w-40 font-sans">De → A</th>
              <th className="px-3 py-2.5 text-left font-sans">Usuario</th>
            </tr>
          </THead>
          <TBody>
            {historial.map((h) => (
              <tr key={h.id} className="hover:bg-primary-500/5 dark:hover:bg-primary-500/5 transition-colors">
                <td className="px-3 py-2.5 border-r border-slate-150 dark:border-slate-800 font-mono text-xs text-slate-550 dark:text-slate-400 font-semibold">
                  {new Date(h.created_at).toLocaleString('es-CL')}
                </td>
                <td className="px-3 py-2.5 border-r border-slate-150 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-300">
                  {h.item_codigo_noatum}
                </td>
                <td className="px-3 py-2.5 border-r border-slate-150 dark:border-slate-800 font-mono text-xs">
                  {h.ubicacion_anterior ? formatUbicacion(h.ubicacion_anterior) : '—'} → {formatUbicacion(h.ubicacion_nueva)}
                </td>
                <td className="px-3 py-2.5 text-slate-650 dark:text-slate-350 font-medium">{h.usuario}</td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
    </Modal>
  );
}

// Calibración GPS (admin-only). La bodega real no es un rectángulo, así
// que además de recalibrar los 4 puntos sembrados por la migración, el
// admin puede agregar tantos puntos extra como haga falta — más puntos
// bien repartidos por el perímetro real mejoran el ajuste de la
// transformación GPS→mapa (ver lib/geo/affineTransform.js), y no hay
// ninguna razón para limitarlo a 4. Agregar uno es: tocar en el plano
// dónde va (map_x/map_y), ponerle un nombre, y — parado físicamente en
// ese mismo lugar — capturar la posición GPS real en un solo paso
// (getCurrentPosition, no watchPosition: acá alcanza una sola lectura
// buena, no hace falta seguimiento continuo).
// La primera lectura que devuelve getCurrentPosition suele venir de
// triangulación por WiFi/antenas (rápida pero puede errar por 100+
// metros) — el chip GPS real recién se "afirma" después de unos
// segundos captando satélites. Para calibrar (a diferencia del GPS en
// vivo, donde 5-15m de margen es aceptable) sí vale la pena esperar:
// se escuchan varias lecturas durante unos segundos y se usa la de
// mejor precisión (`accuracy` más chico), no la primera que llegue.
// watchPosition() tiene fama de comportarse mal en algunos navegadores
// móviles (no dispara el callback de éxito ni una sola vez en ciertos
// casos, aunque haya señal real) — por eso esto NO usa watchPosition.
// En cambio, pide la posición varias veces seguidas con
// getCurrentPosition (la función simple, la que sí venía funcionando)
// y se queda con la lectura de mejor precisión de todo el grupo.
function captureBestPosition({ durationMs = 15000, intervalMs = 2500 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Este navegador no soporta geolocalización.'));
      return;
    }
    let best = null;
    let permissionDenied = false;
    let timer = null;
    const start = Date.now();

    const attempt = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) permissionDenied = true;
          // POSITION_UNAVAILABLE / TIMEOUT de un intento puntual: se
          // ignora, el siguiente intento del ciclo puede sí funcionar.
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: intervalMs }
      );
    };

    attempt();
    timer = setInterval(() => {
      if (permissionDenied || Date.now() - start >= durationMs) {
        clearInterval(timer);
        if (best) resolve(best);
        else if (permissionDenied) reject(new Error('El navegador no tiene permiso de ubicación — revisa los permisos de ubicación de este sitio (y de la app del navegador) en la configuración del celular.'));
        else reject(new Error('No se pudo obtener una posición GPS en 15 segundos — prueba al aire libre, lejos de techos/contenedores metálicos, y que la ubicación del celular esté en modo "Alta precisión".'));
        return;
      }
      attempt();
    }, intervalMs);
  });
}

function CalibracionModal({ refs, zones, showToast, onSaved, onClose }) {
  const [markingId, setMarkingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [pendingPoint, setPendingPoint] = useState(null); // { x, y } en coords del plano
  const [newLabel, setNewLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const svgRef = useRef(null);

  // Aviso inmediato SOLO ante un posible error de dedo (marcar el mismo
  // punto dos veces sin querer) — nunca bloquea ni descarta nada, el
  // punto siempre queda guardado tal cual se marcó. El GPS de celular
  // tiene su propio margen de error (puede ser de 20-50m), así que dos
  // puntos que en la realidad están bien separados pueden guardarse con
  // coordenadas que parecen "cercanas" solo por ruido de la señal —
  // por eso el umbral es chico (3m, casi el mismo lugar exacto) en vez
  // de una distancia que el propio GPS ya puede confundir por su cuenta.
  const MIN_SEPARATION_M = 3;
  const warnIfTooClose = (lat, lng, excludeId) => {
    const cercano = refs.find((r) =>
      r.id !== excludeId && Number.isFinite(r.lat) && Number.isFinite(r.lng) &&
      haversineMeters(lat, lng, r.lat, r.lng) < MIN_SEPARATION_M
    );
    if (cercano) {
      showToast?.(
        `Este punto quedó prácticamente en el mismo lugar que "${cercano.label}" — si fue sin querer, márcalo de nuevo parado en el lugar correcto.`,
        'warning'
      );
    }
  };

  const handleMarcar = async (ref) => {
    setMarkingId(ref.id);
    showToast?.('Buscando la mejor señal GPS — quédate quieto unos 15 segundos…', 'info');
    try {
      const pos = await captureBestPosition();
      await mapaBodegaService.marcarReferenciaGps(ref.id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
      showToast?.(`Punto "${ref.label}" calibrado (precisión ~${Math.round(pos.coords.accuracy)}m).`, 'success');
      warnIfTooClose(pos.coords.latitude, pos.coords.longitude, ref.id);
      onSaved?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setMarkingId(null);
    }
  };

  const handleEliminar = async (ref) => {
    setDeletingId(ref.id);
    try {
      await mapaBodegaService.eliminarReferenciaGps(ref.id);
      showToast?.(`Punto "${ref.label}" eliminado.`, 'success');
      onSaved?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleMapClick = (e) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEWBOX.width;
    const y = ((e.clientY - rect.top) / rect.height) * VIEWBOX.height;
    setPendingPoint({ x, y });
  };

  const handleCrearYMarcar = async () => {
    if (!pendingPoint || !newLabel.trim()) return;
    setCreating(true);
    showToast?.('Buscando la mejor señal GPS — quédate quieto unos 15 segundos…', 'info');
    try {
      const pos = await captureBestPosition();
      await mapaBodegaService.crearReferenciaGps({
        label: newLabel.trim(),
        map_x: pendingPoint.x,
        map_y: pendingPoint.y,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
      showToast?.(`Punto "${newLabel.trim()}" agregado y calibrado (precisión ~${Math.round(pos.coords.accuracy)}m).`, 'success');
      warnIfTooClose(pos.coords.latitude, pos.coords.longitude, null);
      setPendingPoint(null);
      setNewLabel('');
      onSaved?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const calibratedCount = refs.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).length;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Calibrar mapa GPS"
      subtitle={`Con 3 o más puntos calibrados (llevas ${calibratedCount}) ya funciona la ubicación en vivo para todos. Como la bodega no es un cuadrado perfecto, agrega los puntos extra que necesites en las esquinas/quiebres reales del predio — mientras más repartidos, más preciso queda.`}
    >
      <div className="space-y-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
            Agregar un punto nuevo — toca en el plano dónde va
          </p>
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
              className="w-full h-auto select-none bg-slate-50 dark:bg-slate-950/60 cursor-crosshair"
              onClick={handleMapClick}
              role="img"
              aria-label="Elegir ubicación del nuevo punto de referencia"
            >
              {zones.filter((z) => z.points).map((zone) => {
                const colors = GROUP_COLORS[zone.group] || GROUP_COLORS.OTRO;
                return (
                  <polygon
                    key={zone.key}
                    points={zone.points}
                    fill={zone.kind === 'material' ? colors.fillEmpty : colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={zone.kind === 'material' ? 2 : 1.5}
                    strokeDasharray={zone.kind === 'material' ? undefined : '6 4'}
                  />
                );
              })}
              {refs.map((ref) => (
                <circle key={ref.id} cx={ref.map_x} cy={ref.map_y} r={9} fill={Number.isFinite(ref.lat) ? '#10b981' : '#94a3b8'} stroke="#ffffff" strokeWidth={2}>
                  <title>{ref.label}</title>
                </circle>
              ))}
              {pendingPoint && (
                <circle cx={pendingPoint.x} cy={pendingPoint.y} r={10} fill="none" stroke="#f59e0b" strokeWidth={3} strokeDasharray="4 3" />
              )}
            </svg>
          </div>
          {pendingPoint && (
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <TextInput
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder='Nombre del punto (ej. "Esquina portón secundario")'
                className="flex-1 min-w-[220px]"
              />
              <Button variant="primary" size="sm" icon={Crosshair} loading={creating} disabled={!newLabel.trim()} onClick={handleCrearYMarcar}>
                Capturar mi posición GPS aquí
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setPendingPoint(null); setNewLabel(''); }}>Cancelar</Button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Puntos existentes</p>
          {refs.length === 0 ? (
            <EmptyState icon={Crosshair} title="Sin puntos de referencia" subtitle="No se encontraron puntos de calibración — revisa que se haya corrido la migración de Mapa de Bodega en Supabase." />
          ) : (
            refs.map((ref) => {
              const captured = Number.isFinite(ref.lat) && Number.isFinite(ref.lng);
              const lowAccuracy = captured && Number.isFinite(ref.accuracy_m) && ref.accuracy_m > 20;
              return (
                <div key={ref.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{ref.label}</p>
                    {captured ? (
                      <p className={`text-[11px] font-semibold ${lowAccuracy ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        Marcado por {ref.captured_by} · precisión ~{Math.round(ref.accuracy_m || 0)}m
                        {lowAccuracy ? ' — revisar, precisión baja' : ''}
                      </p>
                    ) : (
                      <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500">Sin marcar</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant={captured ? 'secondary' : 'primary'}
                      size="sm"
                      icon={Crosshair}
                      loading={markingId === ref.id}
                      onClick={() => handleMarcar(ref)}
                    >
                      {captured ? 'Volver a marcar' : 'Marcar aquí'}
                    </Button>
                    <Button variant="danger" size="sm" icon={X} loading={deletingId === ref.id} onClick={() => handleEliminar(ref)}>
                      Quitar
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}

const TRAZADO_MIN_STEP_M = 2; // no agregar un punto nuevo si no te moviste al menos esto
const TRAZADO_MAX_ACCURACY_M = 20; // descartar lecturas con mucho ruido

// Alternativa a CalibracionModal: en vez de marcar 3-4 puntos sueltos y
// esperar que alcancen para ajustar una transformación GPS→plano (lo que
// falla si el predio no tiene esquinas accesibles bien separadas), un
// admin camina el borde real del patio con el GPS activo y la app arma
// el polígono real a partir de ese recorrido. Resolver "en qué patio
// está alguien" contra este polígono (ver resolveZoneFromGpsPolygons en
// lib/geo/affineTransform.js) no depende de ninguna transformación —
// compara el punto GPS directo contra el polígono caminado.
function TrazarZonaModal({ zonePolygons, materialZoneKeys, showToast, onSaved, onClose }) {
  const [selectedZone, setSelectedZone] = useState('');
  const [walking, setWalking] = useState(false);
  const [points, setPoints] = useState([]);
  const [saving, setSaving] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const watchIdRef = useRef(null);
  const lastPointRef = useRef(null);

  const handlePosition = useCallback((pos) => {
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;
    if (Number.isFinite(accuracy) && accuracy > TRAZADO_MAX_ACCURACY_M) return;
    const last = lastPointRef.current;
    if (last && haversineMeters(lat, lng, last.lat, last.lng) < TRAZADO_MIN_STEP_M) return;
    lastPointRef.current = { lat, lng };
    setPoints((prev) => [...prev, { lat, lng, accuracy }]);
  }, []);

  const startWalk = () => {
    if (!selectedZone) return;
    if (!navigator.geolocation) {
      showToast?.('Este navegador no soporta geolocalización.', 'error');
      return;
    }
    setPoints([]);
    lastPointRef.current = null;
    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      (err) => showToast?.(`No se pudo obtener tu ubicación: ${err.message}`, 'error'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    );
    setWalking(true);
  };

  const stopWalk = () => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = null;
    setWalking(false);
  };

  // Nunca debe seguir corriendo si se cierra el modal a mitad de camino.
  useEffect(() => () => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  const handleChangeZone = (key) => {
    if (walking) stopWalk();
    setSelectedZone(key);
    setPoints([]);
  };

  const handleGuardar = async () => {
    if (points.length < 3) {
      showToast?.('Hacen falta al menos 3 puntos caminados para trazar el patio.', 'warning');
      return;
    }
    // Si todavía estaba caminando, frena solo — antes había que acordarse
    // de tocar "Terminar caminata" primero, y como el botón de guardar
    // quedaba apagado mientras tanto, tocarlo en ese estado no hacía
    // absolutamente nada (ni error ni aviso), lo que parecía que la app
    // se había colgado en vez de simplemente estar esperando ese paso.
    if (walking) stopWalk();
    setSaving(true);
    try {
      await mapaBodegaService.guardarZonaPoligono(selectedZone, points);
      showToast?.(`Patio "${selectedZone}" trazado con ${points.length} puntos.`, 'success');
      setPoints([]);
      onSaved?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBorrarTrazado = async () => {
    setBorrando(true);
    try {
      await mapaBodegaService.eliminarZonaPoligono(selectedZone);
      showToast?.(`Trazado de "${selectedZone}" borrado.`, 'success');
      onSaved?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setBorrando(false);
    }
  };

  // Vista previa liviana: normaliza los puntos caminados (lat/lng reales)
  // a un cuadrado de 0 a 200 para poder dibujarlos, sin necesitar ninguna
  // calibración — es solo para que quien está caminando vea que el
  // recorrido tiene la forma esperada, no un plano en escala real.
  const previewPoints = useMemo(() => {
    if (points.length < 2) return null;
    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const spanLat = maxLat - minLat || 1e-6;
    const spanLng = maxLng - minLng || 1e-6;
    const pad = 18;
    const size = 200;
    return points.map((p) => {
      const x = pad + ((p.lng - minLng) / spanLng) * (size - pad * 2);
      const y = pad + (1 - (p.lat - minLat) / spanLat) * (size - pad * 2);
      return { x, y };
    });
  }, [points]);

  const yaTrazado = zonePolygons[selectedZone];

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Trazar patios caminando"
      subtitle="Elige un patio y camina su borde real con el GPS activo — la app arma el polígono a partir de tu recorrido. Más confiable que calibrar por puntos sueltos, sobre todo si el predio no tiene esquinas bien separadas y accesibles."
    >
      <div className="space-y-5">
        <Field label="Patio a trazar">
          <Select
            value={selectedZone}
            onChange={(e) => handleChangeZone(e.target.value)}
            disabled={walking}
            placeholder="Selecciona un patio…"
            options={materialZoneKeys}
          />
        </Field>
        {selectedZone && (
          <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500 -mt-3">
            {zonePolygons[selectedZone]
              ? `Ya trazado — ${zonePolygons[selectedZone].length} puntos`
              : 'Todavía sin trazar'}
          </p>
        )}

        {selectedZone && (
          <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                {walking ? `Caminando — ${points.length} punto(s) capturados` : `${points.length} punto(s) capturados`}
              </p>
              {!walking ? (
                <Button variant="primary" size="sm" icon={Satellite} onClick={startWalk}>
                  {points.length > 0 ? 'Empezar de nuevo' : 'Empezar a caminar el borde'}
                </Button>
              ) : (
                <Button variant="warning" size="sm" icon={X} onClick={stopWalk}>Terminar caminata</Button>
              )}
            </div>

            {previewPoints && (
              <svg viewBox="0 0 200 200" className="w-full max-w-[240px] mx-auto h-auto bg-slate-50 dark:bg-slate-950/60 rounded-lg border border-slate-200 dark:border-slate-800">
                <polygon
                  points={previewPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="rgba(37,99,235,0.15)"
                  stroke="#2563eb"
                  strokeWidth={2}
                />
                {walking && previewPoints.length > 0 && (
                  <circle cx={previewPoints[previewPoints.length - 1].x} cy={previewPoints[previewPoints.length - 1].y} r={5} fill="#f59e0b">
                    <animate attributeName="r" values="5;8;5" dur="1.4s" repeatCount="indefinite" />
                  </circle>
                )}
              </svg>
            )}

            <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500">
              Camina por el borde real del patio dando toda la vuelta, hasta volver cerca de donde empezaste — mientras más esquinas/quiebres marques (pasando por ahí despacio), más preciso queda el trazado.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {yaTrazado && !walking && (
                <Button variant="danger" size="sm" loading={borrando} onClick={handleBorrarTrazado}>
                  Borrar trazado actual
                </Button>
              )}
              <Button
                variant="confirm"
                size="sm"
                loading={saving}
                disabled={points.length < 3}
                onClick={handleGuardar}
              >
                Guardar trazado ({points.length} puntos)
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

const ZONE_KEY_RE = /^[A-Z0-9_-]{1,30}$/;
const ZONE_KIND_OPTIONS = [
  { value: 'material', label: 'Patio de material (destino de materiales)' },
  { value: 'no-material', label: 'Área de terceros (solo referencia, ej. Gasco)' },
  { value: 'building', label: 'Edificio/instalación (solo referencia)' },
];

// Crea un patio nuevo: se define la identidad acá (clave/nombre/grupo/
// tipo) y recién al cerrar este modal aparece dibujado como un cuadrado
// por defecto en el centro del mapa, listo para arrastrar a su lugar
// real — el alta de verdad (POST) pasa recién cuando se aprieta
// "Guardar" en la barra de edición, junto con la forma final.
function NuevaZonaModal({ existingKeys, onConfirm, onClose }) {
  const [zoneKey, setZoneKey] = useState('');
  const [label, setLabel] = useState('');
  const [labelTouched, setLabelTouched] = useState(false);
  const [group, setGroup] = useState('OTRO');
  const [kind, setKind] = useState('material');

  const keyUpper = zoneKey.trim().toUpperCase();
  const keyError = keyUpper && !ZONE_KEY_RE.test(keyUpper)
    ? 'Solo letras, números, "-" o "_" (máx 30 caracteres)'
    : (existingKeys.includes(keyUpper) ? 'Ya existe un patio con esa clave' : null);
  const canSubmit = keyUpper && !keyError && (label.trim() || keyUpper);

  return (
    <Modal open onClose={onClose} size="md" title="Agregar patio" subtitle="Elige una clave única y un nombre — después lo arrastras a su lugar en el mapa.">
      <div className="space-y-4">
        <Field label="Clave del patio" required hint='Ej. "P6" o "PATIO_NUEVO" — es lo que queda guardado en cada material que se ubique acá.' error={keyError}>
          <TextInput
            value={zoneKey}
            onChange={(e) => {
              const v = e.target.value.toUpperCase();
              setZoneKey(v);
              if (!labelTouched) setLabel(v);
            }}
            placeholder="P6"
          />
        </Field>
        <Field label="Nombre visible" required hint="El texto que se ve dibujado en el mapa.">
          <TextInput value={label} onChange={(e) => { setLabel(e.target.value); setLabelTouched(true); }} placeholder="P6" />
        </Field>
        <Field label="Color/grupo">
          <Select value={group} onChange={(e) => setGroup(e.target.value)} options={Object.keys(GROUP_COLORS)} />
        </Field>
        <Field label="Tipo de zona">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            {ZONE_KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon={Plus}
            disabled={!canSubmit}
            onClick={() => onConfirm({ zoneKey: keyUpper, label: label.trim() || keyUpper, group, kind })}
          >
            Agregar al mapa
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// Renombrar un patio cambia su clave real (lo que queda guardado en cada
// material) — por eso pide confirmación explícita mostrando qué se va a
// actualizar, no es solo cambiar un texto cosmético. onConfirm hace el
// llamado real y solo cierra el modal si sale bien (si falla, showToast
// ya avisó el motivo y el modal se queda abierto para reintentar).
function RenombrarZonaModal({ zone, existingKeys, showToast, onConfirm, onClose }) {
  const [newKey, setNewKey] = useState(zone?.key || '');
  const [label, setLabel] = useState(zone?.label || '');
  const [saving, setSaving] = useState(false);

  const keyUpper = newKey.trim().toUpperCase();
  const keyChanged = keyUpper !== zone?.key;
  const keyError = !keyUpper
    ? 'La clave no puede quedar vacía'
    : (!ZONE_KEY_RE.test(keyUpper)
      ? 'Solo letras, números, "-" o "_" (máx 30 caracteres)'
      : (keyChanged && existingKeys.includes(keyUpper) ? 'Ya existe un patio con esa clave' : null));
  const canSubmit = !keyError && label.trim();

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await onConfirm({ newKey: keyUpper, label: label.trim() });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="md" title={`Renombrar "${zone?.key}"`}>
      <div className="space-y-4">
        <Field label="Nombre visible" required>
          <TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder={zone?.key} />
        </Field>
        <Field label="Clave (avanzado)" required error={keyError} hint="Cambiarla actualiza también la ubicación guardada de cualquier material que ya esté en este patio.">
          <TextInput value={newKey} onChange={(e) => setNewKey(e.target.value.toUpperCase())} placeholder={zone?.key} />
        </Field>
        {keyChanged && !keyError && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 px-3 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            Los materiales que ya estén en "{zone?.key}" van a quedar en "{keyUpper}" automáticamente.
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon={Tag} disabled={!canSubmit} loading={saving} onClick={handleSubmit}>
            {keyChanged ? 'Renombrar y actualizar materiales' : 'Guardar nombre'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// Diagnóstico de por qué el GPS te asigna un patio y no otro (admin).
// Muestra, para tu posición actual, el puntaje de CADA patio trazado
// (distancia al centro del trazado ÷ su radio) ordenado de mejor a peor,
// más el tamaño de cada trazado. Sirve para ver de una si un trazado
// quedó corrido (su centro cae lejos de donde está el patio de verdad) o
// quedó demasiado grande (radio enorme que se come a los vecinos), en
// vez de tener que adivinar caminando una y otra vez.
function DiagnosticoGpsModal({ zonePolygons, showToast, onClose }) {
  const [pos, setPos] = useState(null);
  const [error, setError] = useState(null);
  const watchRef = useRef(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setError('Este navegador no soporta geolocalización.');
      return undefined;
    }
    watchRef.current = navigator.geolocation.watchPosition(
      (p) => { setPos(p.coords); setError(null); },
      (err) => setError(err.message),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    );
    return () => {
      if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    };
  }, []);

  const scores = useMemo(
    () => (pos ? scoreZonesFromGpsPolygons(pos.latitude, pos.longitude, zonePolygons) : []),
    [pos, zonePolygons]
  );

  const copiarDatos = async () => {
    const texto = JSON.stringify({
      posicion: pos ? { lat: pos.latitude, lng: pos.longitude, precision_m: pos.accuracy } : null,
      puntajes: scores,
      trazados: Object.fromEntries(
        Object.entries(zonePolygons).map(([k, v]) => [k, { puntos: v.length }])
      ),
    }, null, 2);
    try {
      await navigator.clipboard.writeText(texto);
      showToast?.('Datos copiados — pegalos en el chat para analizarlos.', 'success');
    } catch {
      showToast?.('No se pudo copiar automáticamente.', 'error');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Diagnóstico GPS"
      subtitle="Párate donde el patio se detecta mal y observa qué puntaje saca cada trazado. Gana el más bajo; por encima de 1.35 se considera 'en tránsito'."
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3">
          {error ? (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>
          ) : !pos ? (
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Buscando señal GPS…</p>
          ) : (
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Precisión actual: ±{Math.round(pos.accuracy)}m
              </p>
              <p className="text-[11px] font-mono text-slate-450 dark:text-slate-500">
                {pos.latitude.toFixed(6)}, {pos.longitude.toFixed(6)}
              </p>
            </div>
          )}
        </div>

        {scores.length === 0 ? (
          <EmptyState icon={Satellite} title="Sin patios trazados" subtitle="Todavía no hay ningún patio trazado caminando para comparar." />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {scores.map((s, i) => {
              const gana = i === 0 && s.score <= ZONE_SCORE_MAX;
              return (
                <div
                  key={s.key}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 ${
                    gana ? 'bg-emerald-50 dark:bg-emerald-950/20' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className={`text-sm font-bold ${gana ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
                      {s.key}{gana ? ' — detectado' : ''}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500">
                      Estás a {Math.round(s.distM)}m de su centro · el patio mide ~{Math.round(s.radiusM * 2)}m de lado a lado
                    </p>
                  </div>
                  <span className={`font-mono text-sm font-bold shrink-0 ${gana ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {s.score.toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500">
          Si el patio correcto saca un puntaje alto, su trazado quedó corrido o incompleto — conviene volver a trazarlo caminando el borde entero, despacio en las esquinas.
        </p>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={copiarDatos} disabled={!pos}>Copiar datos</Button>
          <Button variant="primary" onClick={onClose}>Cerrar</Button>
        </div>
      </div>
    </Modal>
  );
}
