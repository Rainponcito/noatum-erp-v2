'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { PackageSearch, History, Search, MoveRight, MapPin, X, Satellite, Crosshair, Pencil, Save, Undo2, RotateCcw, Plus, Tag, Trash2, Compass, Navigation, ZoomIn, ChevronLeft, FileText, Boxes } from 'lucide-react';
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
import { GROUP_COLORS, VIEWBOX, zoneCentroid, getZoneByKey, zoneCells, zoneBounds, parseUbicacion, parsePoints, serializePoints } from '@/lib/warehouseZones';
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

// materialZoneKeys opcional: sin él, cae en la semilla estática (WAREHOUSE_ZONES)
// y un patio/contenedor creado desde la app no separa bien su celda/rack —
// pasalo siempre que lo tengas a mano (ver RelocateModal)
function formatUbicacion(value, materialZoneKeys, isContenedor) {
  const { zoneKey, cellIndex } = parseUbicacion(value, materialZoneKeys);
  if (!zoneKey) return 'Sin definir';
  return cellIndex ? `${zoneKey} · ${isContenedor ? 'Rack' : 'Celda'} ${cellIndex}` : zoneKey;
}

// para no apilar los puntitos si hay varias personas en la misma zona
const DOT_OFFSETS = [
  { dx: 0, dy: 0 }, { dx: -22, dy: -14 }, { dx: 22, dy: -14 }, { dx: -22, dy: 14 }, { dx: 22, dy: 14 },
  { dx: -40, dy: 0 }, { dx: 40, dy: 0 }, { dx: 0, dy: -34 }, { dx: 0, dy: 34 },
];

// mismo bote de pintura de Materiales/Preservación/Historial (lib/constants.js)
const PAINT_ROW_CLASS = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c.rowClass]));
const PAINT_SWATCH = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c.swatch]));

// mapa clickeable de la bodega (plano vectorial propio) + cambio de ubicación
// de materiales + personas marcadas a mano (vía el mismo Presence del Header).
// el punto que se mueve solo con GPS necesita calibración de un admin primero.
export default function MapaBodegaView({ user, statuses, movimientos, showToast }) {
  const items = useMemo(() => (statuses || []).map((s) => s.item).filter(Boolean), [statuses]);
  const { online, updatePresence } = usePresenceContext();
  const [markMode, setMarkMode] = useState(false);
  const [relocateScope, setRelocateScope] = useState(null); // null=cerrado; { zoneKey, cellIndex? } — zoneKey null es el selector global
  // pila de zoom: [] = mapa completo; [patio] = patio agrandado; [patio, contenedor] = contenedor agrandado (sus racks)
  const [zoomStack, setZoomStack] = useState([]);
  const [historialOpen, setHistorialOpen] = useState(false);
  const [calibracionOpen, setCalibracionOpen] = useState(false);
  const [trazarOpen, setTrazarOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);

  // GPS en vivo + calibración vive en LiveLocationContext (nivel app), este
  // mapa es solo un consumidor más, no el dueño del estado
  const {
    gpsActive, toggleGps, transform, calibratedCount, gpsRefs, refreshGpsRefs,
    zonePolygons, refreshZonePolygons, tracedZoneCount, effectiveZones, refreshZonas, myZone,
    myGpsAccuracy, myGpsWeakSignal, myLiveLocation,
  } = useLiveLocation();

  // 'contenedor' cuenta como destino válido igual que 'material' — solo cambia
  // en que vive anidado dentro de un patio y su grilla es de racks exactos
  const materialZoneKeys = useMemo(
    () => effectiveZones.filter((z) => z.kind === 'material' || z.kind === 'contenedor').map((z) => z.key),
    [effectiveZones]
  );
  // solo los patios de primer nivel (sin padre) se ven en el mapa completo —
  // los contenedores aparecen recién al zoomear su patio
  const topLevelZoneKeys = useMemo(
    () => effectiveZones.filter((z) => z.kind !== 'contenedor').map((z) => z.key),
    [effectiveZones]
  );

  const handleToggleGps = useCallback(() => {
    toggleGps((msg) => showToast?.(msg, 'error'));
  }, [toggleGps, showToast]);

  // editor del plano (admin-only). draftZones = cambios de forma sin guardar de
  // esta sesión, el resto de la app sigue viendo la última forma guardada hasta
  // apretar "Guardar". newZonesMeta = patios creados que faltan persistir.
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
  const [celdasZonaOpen, setCeldasZonaOpen] = useState(false);

  // brújula: rota el plano según hacia dónde mira la persona (estilo GPS de
  // auto). combina heading del sensor + norte real dentro del plano dibujado
  // (mapNorthBearingDeg, de la calibración GPS) + posición propia, para girar
  // alrededor de uno mismo y no del centro del mapa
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

  // brújula se apaga sola al entrar a editar: con el mapa rotado, arrastrar
  // vértices calcularía mal la posición. mismo motivo para el zoom: arrastrar
  // un vértice mientras el patio está agrandado calcularía mal la posición
  useEffect(() => {
    if (editMode && compassMode) {
      stopHeading();
      setCompassMode(false);
    }
    if (editMode) setZoomStack([]);
  }, [editMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopHeading(), [stopHeading]);

  // ojo: si el ángulo se recalculara siempre 0-360°, cruzar 359°→1° hace que
  // la transición CSS anime por el camino largo (casi 360°) — se guarda un
  // ángulo continuo sin envolver y se suma solo la diferencia más corta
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

  // flecha de norte fijo (no rota con el mapa), referencia de orientación
  const northArrowDegRef = useRef(0);
  const northArrowDeg = useMemo(() => {
    if (heading == null) {
      northArrowDegRef.current = 0;
      return 0;
    }
    const target = ((360 - heading) % 360 + 360) % 360;
    return unwrapAngle(northArrowDegRef, target);
  }, [heading]);

  // punto de giro del mapa. el GPS manda lecturas cada ~1.2s aunque estés
  // parado (con su ruido normal), así que recentrar en cada lectura hacía
  // temblar el mapa — solo se recentra si te moviste de verdad (>4m)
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
      .map(([key, meta]) => ({
        key, label: meta.label, descripcion: '', group: meta.group, kind: meta.kind,
        points: serializePoints(draftZones[key] || []), racks: meta.racks || null, parentZoneKey: meta.parentZoneKey || null,
      }));
    return [...effectiveZones, ...extra];
  }, [effectiveZones, newZonesMeta, draftZones]);

  const zoneByKey = useMemo(() => Object.fromEntries(renderZones.map((z) => [z.key, z])), [renderZones]);

  const zoneCellsByKey = useMemo(
    () => Object.fromEntries(renderZones.filter((z) => z.kind === 'material' || z.kind === 'contenedor').map((z) => [z.key, zoneCells(z)])),
    [renderZones]
  );

  const containersByParent = useMemo(() => {
    const map = {};
    for (const z of renderZones) {
      if (z.kind !== 'contenedor' || !z.parentZoneKey) continue;
      if (!map[z.parentZoneKey]) map[z.parentZoneKey] = [];
      map[z.parentZoneKey].push(z);
    }
    return map;
  }, [renderZones]);

  // pila de zoom -> objetos de zona reales (o null si algo se borró mientras estaba zoomeado)
  const zoomedZones = useMemo(() => zoomStack.map((k) => zoneByKey[k]).filter(Boolean), [zoomStack, zoneByKey]);
  const zoomedZone = zoomedZones[zoomedZones.length - 1] || null;
  // el zoom se cae solo si la zona que se estaba mirando ya no existe (borrada por otro admin)
  useEffect(() => {
    if (zoomStack.length > 0 && zoomedZones.length !== zoomStack.length) setZoomStack(zoomedZones.map((z) => z.key));
  }, [zoomStack, zoomedZones]);

  // encuadra el SVG a los límites de la zona zoomeada, en las mismas
  // coordenadas VIEWBOX que todo lo demás — mismo criterio que zoneCentroid
  const zoomTransform = useMemo(() => {
    if (!zoomedZone) return null;
    const draftPts = draftZones[zoomedZone.key];
    const bounds = draftPts
      ? { minX: Math.min(...draftPts.map((p) => p.x)), maxX: Math.max(...draftPts.map((p) => p.x)), minY: Math.min(...draftPts.map((p) => p.y)), maxY: Math.max(...draftPts.map((p) => p.y)) }
      : zoneBounds(zoomedZone);
    if (!bounds) return null;
    const pad = 50;
    const w = (bounds.maxX - bounds.minX) + pad * 2;
    const h = (bounds.maxY - bounds.minY) + pad * 2;
    const scale = Math.min(VIEWBOX.width / w, VIEWBOX.height / h);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    return { scale, tx: VIEWBOX.width / 2 - cx * scale, ty: VIEWBOX.height / 2 - cy * scale };
  }, [zoomedZone, draftZones]);

  const handleZoomIn = useCallback((zoneKey) => setZoomStack((prev) => [...prev, zoneKey]), []);
  const handleZoomBack = useCallback(() => setZoomStack((prev) => prev.slice(0, -1)), []);
  const handleZoomReset = useCallback(() => setZoomStack([]), []);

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

  // agrega vértice en el punto medio de un lado y arranca arrastrándolo ya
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
          await mapaBodegaService.crearZona({ zoneKey, label: meta.label, group: meta.group, kind: meta.kind, points: pts, racks: meta.racks, parentZoneKey: meta.parentZoneKey });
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

  const handleConfirmNuevaZona = ({ zoneKey, label, group, kind, racks, parentZoneKey }) => {
    // un contenedor nace chico y centrado DENTRO de su patio padre (así ya
    // arranca en el lugar correcto, en vez de en el medio del mapa entero)
    const parentBounds = kind === 'contenedor' ? zoneBounds(renderZones.find((z) => z.key === parentZoneKey)) : null;
    const cx = parentBounds ? (parentBounds.minX + parentBounds.maxX) / 2 : VIEWBOX.width / 2;
    const cy = parentBounds ? (parentBounds.minY + parentBounds.maxY) / 2 : VIEWBOX.height / 2;
    const size = kind === 'contenedor' ? 45 : 140;
    setDraftZones((prev) => ({
      ...prev,
      [zoneKey]: [
        { x: cx - size, y: cy - size }, { x: cx + size, y: cy - size },
        { x: cx + size, y: cy + size }, { x: cx - size, y: cy + size },
      ],
    }));
    setNewZonesMeta((prev) => ({ ...prev, [zoneKey]: { label, group, kind, racks: racks || null, parentZoneKey: parentZoneKey || null } }));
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

  const handleConfirmCeldasZona = async (racks) => {
    const zoneKey = selectedEditZone;
    try {
      await mapaBodegaService.actualizarCeldas(zoneKey, racks);
      showToast?.(
        racks ? `"${zoneKey}" ahora tiene ${racks} celda${racks === 1 ? '' : 's'}.` : `"${zoneKey}" volvió a la grilla automática.`,
        'success'
      );
      setCeldasZonaOpen(false);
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
      // el draft de este patio ya no aplica, se borró de verdad o se descartó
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

  // tu propio punto sale directo de myLiveLocation, no espera el viaje de
  // ida y vuelta por Presence — los demás igual te ven vía `online`
  const gpsPeople = useMemo(() => {
    const others = online.filter(
      (u) => u.username !== user?.username && u.source === 'gps' && Number.isFinite(u.mapX) && Number.isFinite(u.mapY)
    );
    if (myLiveLocation && Number.isFinite(myLiveLocation.mapX) && Number.isFinite(myLiveLocation.mapY)) {
      return [{ ...myLiveLocation, username: user?.username, name: user?.name }, ...others];
    }
    return others;
  }, [online, myLiveLocation, user?.username, user?.name]);

  // tocar un patio (mapa completo) o un contenedor (patio zoomeado) agranda esa
  // zona en vez de abrir el modal directo — ver handleZoomedBackgroundClick /
  // handleRackClick para dónde termina abriéndose el modal de verdad
  const handleZoneTap = useCallback((zoneKey) => {
    if (markMode) {
      updatePresence({ zone: zoneKey, source: 'manual', lat: null, lng: null, mapX: null, mapY: null });
      setMarkMode(false);
      showToast?.(`Marcaste tu ubicación en ${zoneKey}.`, 'success');
      return;
    }
    handleZoomIn(zoneKey);
  }, [markMode, updatePresence, showToast, handleZoomIn]);

  // fondo del patio ya zoomeado (no un contenedor encima): "todo el patio", como antes del zoom
  const handleZoomedBackgroundClick = useCallback((zoneKey) => {
    setRelocateScope({ zoneKey });
  }, []);

  // rack puntual dentro de un contenedor zoomeado
  const handleRackClick = useCallback((zoneKey, cellIndex) => {
    setRelocateScope({ zoneKey, cellIndex });
  }, []);

  const zoneCounts = useMemo(() => {
    const counts = {};
    for (const it of items) {
      // cuenta por patio, no por celda
      const { zoneKey: key } = parseUbicacion(normalizedUbicacion(it), materialZoneKeys);
      if (!key) continue;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [items, materialZoneKeys]);

  // conteo por rack puntual ("CONTENEDOR-3"), no solo por contenedor — para
  // saber de un vistazo qué racks tienen algo cuando se zoomea un contenedor
  const rackCounts = useMemo(() => {
    const counts = {};
    for (const it of items) {
      const { zoneKey: key, cellIndex } = parseUbicacion(normalizedUbicacion(it), materialZoneKeys);
      if (!key || cellIndex == null) continue;
      const k = `${key}-${cellIndex}`;
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [items, materialZoneKeys]);

  // qué zonas dibujar en el nivel de zoom actual — ver zoomStack más arriba
  const visibleZones = useMemo(() => {
    if (zoomStack.length === 0) return renderZones.filter((z) => z.points && z.kind !== 'contenedor');
    return zoomedZone ? [zoomedZone] : [];
  }, [zoomStack, renderZones, zoomedZone]);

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
                icon={Boxes}
                disabled={
                  !selectedEditZone ||
                  !!newZonesMeta[selectedEditZone] ||
                  !['material', 'contenedor'].includes(renderZones.find((z) => z.key === selectedEditZone)?.kind)
                }
                title={newZonesMeta[selectedEditZone] ? 'Todavía no se guardó — guardalo primero para poder editar sus celdas' : undefined}
                onClick={() => setCeldasZonaOpen(true)}
              >
                Celdas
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
          {zoomStack.length > 0 && (
            <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleZoomBack}
                className="flex items-center gap-1 rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 shadow-md px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-white dark:hover:bg-slate-800"
              >
                <ChevronLeft size={15} />
                {zoomStack.length > 1 ? zoomStack[zoomStack.length - 2] : 'Todo el mapa'}
              </button>
              {zoomStack.length > 1 && (
                <button
                  type="button"
                  onClick={handleZoomReset}
                  className="rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 shadow-md px-3 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 cursor-pointer hover:bg-white dark:hover:bg-slate-800"
                >
                  Todo el mapa
                </button>
              )}
            </div>
          )}
          <div
            className={`rounded-xl overflow-hidden ${markMode ? 'ring-2 ring-amber-400' : ''}`}
            style={{
              transform: compassMode ? `rotate(${rotationDeg}deg)` : undefined,
              transformOrigin: `${rotationOriginPct.x}% ${rotationOriginPct.y}%`,
              // corta a propósito: useDeviceHeading ya viene suavizado, una
              // transición larga acá encima sumaría una segunda capa de atraso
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
            {/* zoom: agranda un patio (o un contenedor dentro de un patio) dentro del
                mismo mapa, en vez de navegar a otra pantalla. mismo patrón que ya usan
                los puntitos GPS (transform + transición CSS) más abajo */}
            <g
              transform={zoomTransform ? `translate(${zoomTransform.tx}, ${zoomTransform.ty}) scale(${zoomTransform.scale})` : undefined}
              style={{ transition: 'transform 300ms ease' }}
            >
            {visibleZones.map((zone) => {
              const isSelectable = zone.kind === 'material' || zone.kind === 'contenedor';
              const count = zoneCounts[zone.key] || 0;
              const people = peopleByZone[zone.key] || [];
              const draftPts = draftZones[zone.key];
              const pointsStr = draftPts ? serializePoints(draftPts) : zone.points;
              const centroid = draftPts
                ? { x: draftPts.reduce((s, p) => s + p.x, 0) / draftPts.length, y: draftPts.reduce((s, p) => s + p.y, 0) / draftPts.length }
                : zoneCentroid(zone);
              const colors = GROUP_COLORS[zone.group] || GROUP_COLORS.OTRO;
              // en el mapa completo, tocar agranda el patio; ya zoomeado, tocar su
              // propio fondo abre el modal con "todo el patio/contenedor" (como antes del zoom)
              const onPolygonClick = editMode
                ? undefined
                : (zoomStack.length === 0 ? () => handleZoneTap(zone.key) : () => handleZoomedBackgroundClick(zone.key));
              const showClickableRacks = zoomStack.length === 2 && zone.kind === 'contenedor' && zone.key === zoomedZone?.key;
              return (
                <g key={zone.key}>
                  <polygon
                    points={pointsStr}
                    onClick={isSelectable ? onPolygonClick : undefined}
                    className={isSelectable && !editMode ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}
                    fill={isSelectable ? (count > 0 ? colors.fill : colors.fillEmpty) : colors.fill}
                    stroke={editMode ? '#f59e0b' : colors.stroke}
                    strokeWidth={isSelectable ? 2.5 : 1.5}
                    strokeDasharray={editMode ? '5 3' : (isSelectable ? undefined : '6 4')}
                  >
                    {isSelectable && (
                      <title>{`${zone.key} — ${zone.descripcion || (zone.kind === 'contenedor' ? `Contenedor, ${zone.racks} racks` : '')} (${count} material${count === 1 ? '' : 'es'}${people.length ? `, ${people.length} persona(s)` : ''})`}</title>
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
                  {showClickableRacks ? (
                    <RackGrid zone={zone} grid={zoneCellsByKey[zone.key]} rackCounts={rackCounts} color={colors.stroke} onRackClick={(idx) => handleRackClick(zone.key, idx)} />
                  ) : (
                    isSelectable && !editMode && <ZoneGridOverlay grid={zoneCellsByKey[zone.key]} color={colors.stroke} />
                  )}
                  {!showClickableRacks && (
                    <text
                      x={centroid.x}
                      y={centroid.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="pointer-events-none select-none"
                      fontSize={isSelectable ? 20 : 13}
                      fontWeight={800}
                      fill={colors.text}
                      style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
                    >
                      {zone.label}
                    </text>
                  )}
                  {!showClickableRacks && isSelectable && count > 0 && (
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
            {zoomStack.length === 1 && zoomedZone && (containersByParent[zoomedZone.key] || []).map((cont) => {
              const contCount = zoneCounts[cont.key] || 0;
              const draftPts = draftZones[cont.key];
              const pointsStr = draftPts ? serializePoints(draftPts) : cont.points;
              const centroid = draftPts
                ? { x: draftPts.reduce((s, p) => s + p.x, 0) / draftPts.length, y: draftPts.reduce((s, p) => s + p.y, 0) / draftPts.length }
                : zoneCentroid(cont);
              const colors = GROUP_COLORS[cont.group] || GROUP_COLORS.OTRO;
              return (
                <g key={cont.key}>
                  <polygon
                    points={pointsStr}
                    onClick={!editMode ? () => handleZoneTap(cont.key) : undefined}
                    className={!editMode ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}
                    fill={contCount > 0 ? colors.fill : colors.fillEmpty}
                    stroke={colors.stroke}
                    strokeWidth={2.5}
                    strokeDasharray="2 2"
                  >
                    <title>{`${cont.key} — Contenedor, ${cont.racks} racks (${contCount} material${contCount === 1 ? '' : 'es'})`}</title>
                  </polygon>
                  <text x={centroid.x} y={centroid.y} textAnchor="middle" dominantBaseline="middle" className="pointer-events-none select-none" fontSize={16} fontWeight={800} fill={colors.text} style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}>
                    {cont.label}
                  </text>
                  <text x={centroid.x} y={centroid.y + 20} textAnchor="middle" dominantBaseline="middle" className="pointer-events-none select-none" fontSize={11} fontWeight={700} fill={colors.text} style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}>
                    {cont.racks} racks{contCount > 0 ? ` · ${contCount} material${contCount === 1 ? '' : 'es'}` : ''}
                  </text>
                </g>
              );
            })}
            {zoomStack.length === 0 && effectiveZones.filter((z) => z.kind === 'landmark' && z.marker).map((zone) => (
              <circle key={zone.key} cx={zone.marker.x} cy={zone.marker.y} r={8} fill={zone.markerColor || '#10b981'} stroke="#ffffff" strokeWidth={2}>
                <title>{zone.label}</title>
              </circle>
            ))}
            {zoomStack.length === 0 && gpsPeople.map((p) => {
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
            </g>
          </svg>
          </div>
        </div>
        <p className="text-[11px] font-semibold text-slate-450 dark:text-slate-500 text-center">
          {markMode
            ? 'Toca el patio donde estás parado ahora para confirmar tu ubicación.'
            : zoomStack.length === 0
              ? 'Toca un patio de color para agrandarlo y ver sus materiales o cambiarlos de lugar. Las zonas grises (Gasco, Syncore, Maniobras) son solo de referencia.'
              : zoomStack.length === 1
                ? 'Toca un contenedor para ver sus racks, o el resto del patio para cambiar materiales de lugar ahí.'
                : 'Toca un rack para ver o mover los materiales que tiene.'}
        </p>
      </Card>

      {relocateScope && (
        <RelocateModal
          scope={relocateScope}
          items={items}
          movimientos={movimientos}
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
          parentOptions={renderZones.filter((z) => z.kind === 'material').map((z) => z.key)}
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

      {celdasZonaOpen && selectedEditZone && (
        <EditarCeldasModal
          zone={renderZones.find((z) => z.key === selectedEditZone)}
          onConfirm={handleConfirmCeldasZona}
          onClose={() => setCeldasZonaOpen(false)}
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

// solo visual, no clickeable — no debe competir con el click del patio completo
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

// grilla de racks de un contenedor zoomeado — a diferencia de ZoneGridOverlay
// (solo visual) cada rack es clickeable: toca uno para ver/mover lo que tiene
function RackGrid({ zone, grid, rackCounts, color, onRackClick }) {
  if (!grid || grid.cells.length === 0) return null;
  return (
    <g>
      {grid.cells.map((cell) => {
        const count = rackCounts[`${zone.key}-${cell.index}`] || 0;
        return (
          <g key={cell.key}>
            <polygon
              points={cell.points}
              onClick={() => onRackClick(cell.index)}
              className="cursor-pointer hover:opacity-70 transition-opacity"
              fill={count > 0 ? 'rgba(37,99,235,0.28)' : 'rgba(148,163,184,0.10)'}
              stroke={color}
              strokeWidth={2}
            >
              <title>{`Rack ${cell.index}${count ? ` — ${count} material${count === 1 ? '' : 'es'}` : ' — vacío'}`}</title>
            </polygon>
            <text
              x={cell.cx}
              y={count > 0 ? cell.cy - 10 : cell.cy}
              textAnchor="middle"
              dominantBaseline="middle"
              className="pointer-events-none select-none"
              fontSize={18}
              fontWeight={800}
              fill={color}
              style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
            >
              Rack {cell.index}
            </text>
            {count > 0 && (
              <text
                x={cell.cx}
                y={cell.cy + 14}
                textAnchor="middle"
                dominantBaseline="middle"
                className="pointer-events-none select-none"
                fontSize={12}
                fontWeight={700}
                fill={color}
                style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
              >
                {count} material{count === 1 ? '' : 'es'}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

// handles del editor de forma (admin-only): círculo grande = mover el patio
// entero, chicos = vértices. usa Pointer Capture, así no hay que rastrear a
// mano cuál handle se está arrastrando
function ZoneShapeEditor({ zoneKey, points, centroid, onDragStart, onDragMove, onDragEnd, onInsertStart }) {
  return (
    <g>
      {/* puntos medios: arrastrarlos agrega un vértice nuevo. van primero para que
          el vértice real (dibujado después, encima) gane el toque si quedan pegados */}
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

// grilla clickeable en vez de una lista plana con 70+ opciones
function CellPicker({ zoneKey, value, onChange, zoneCellsByKey, zones }) {
  const grid = zoneCellsByKey[zoneKey];
  if (!grid || grid.cells.length <= 1) return null;
  const isContenedor = zones?.find((z) => z.key === zoneKey)?.kind === 'contenedor';
  return (
    <Field label={isContenedor ? 'Rack dentro del contenedor' : 'Celda dentro del patio'} hint={isContenedor ? 'Opcional — para dejar el material en un rack puntual.' : 'Opcional — para ubicar el material con más detalle dentro de la zona.'}>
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
          {isContenedor ? 'Todo el contenedor' : 'Todo el patio'}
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
              title={isContenedor ? `Rack ${cell.index}` : `Celda ${cell.index}`}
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

// última recepción (Entrada) de cada ítem -> guía/OC/fecha, mismo criterio de
// "más reciente gana" que computeStock (lib/helpers.js) usa para el stock
function useUltimaRecepcionPorItem(movimientos) {
  return useMemo(() => {
    const map = new Map();
    for (const m of movimientos || []) {
      if (m.tipo !== 'Entrada') continue;
      const prev = map.get(m.itemId);
      if (!prev || String(m.fechaHora || '') > String(prev.fechaHora || '')) map.set(m.itemId, m);
    }
    return map;
  }, [movimientos]);
}

function RelocateModal({ scope, items, movimientos, zones, materialZoneKeys, zoneCellsByKey, showToast, onClose }) {
  const zone = scope.zoneKey ? getZoneByKey(scope.zoneKey, zones) : null;
  const ultimaRecepcionPorItem = useUltimaRecepcionPorItem(movimientos);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [destZone, setDestZone] = useState('');
  const [destCell, setDestCell] = useState(null);
  const [observaciones, setObservaciones] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const nuevaUbicacion = destZone ? (destCell ? `${destZone}-${destCell}` : destZone) : '';
  const fmtUbicacion = (value) => {
    const { zoneKey: k } = parseUbicacion(value, materialZoneKeys);
    const isCont = zones.find((z) => z.key === k)?.kind === 'contenedor';
    return formatUbicacion(value, materialZoneKeys, isCont);
  };

  const scoped = useMemo(() => {
    if (!scope.zoneKey) return items;
    return items.filter((it) => {
      const parsed = parseUbicacion(normalizedUbicacion(it), materialZoneKeys);
      if (parsed.zoneKey !== scope.zoneKey) return false;
      // scope.cellIndex viene de tocar un rack puntual dentro de un contenedor
      // zoomeado (RackGrid) — sin esto se mostrarían todos los racks del contenedor
      if (scope.cellIndex != null && parsed.cellIndex !== scope.cellIndex) return false;
      return true;
    });
  }, [items, scope.zoneKey, scope.cellIndex, materialZoneKeys]);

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

  // incluye el propio patio como destino: mover a otra celda del mismo patio es válido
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
      if (updatedCodes.length) summary.push(`Movidos a ${fmtUbicacion(nuevaUbicacion)}: [${updatedCodes.join(', ')}]`);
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
        title={zone ? (scope.cellIndex != null ? `${zone.key} — Rack ${scope.cellIndex}` : `${zone.key} — ${zone.descripcion || (zone.kind === 'contenedor' ? `Contenedor, ${zone.racks} racks` : '')}`) : 'Cambiar ubicación de materiales'}
        subtitle={zone ? `${scoped.length} material(es) ${scope.cellIndex != null ? 'en este rack' : 'en esta zona'}` : 'Busca los materiales que quieres mover y elige la zona de destino.'}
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
                  {/* mismo bote de pintura que el resto, más notorio que solo el tinte de fondo */}
                  {it.paintColor && (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/10"
                      style={{ backgroundColor: PAINT_SWATCH[it.paintColor] }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{displayNoatumCode(it)} — {it.descripcion}</p>
                    <p className="text-[11px] text-slate-450 dark:text-slate-500 truncate">
                      {it.proveedor || 'Sin proveedor'} · Ubicación actual: {fmtUbicacion(it.ubicacion)}
                    </p>
                    {(() => {
                      const recepcion = ultimaRecepcionPorItem.get(it.id);
                      if (!recepcion) return null;
                      return (
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-450">
                          <span className="inline-flex items-center gap-1"><FileText size={11} className="shrink-0" /> Guía: {recepcion.guia || '—'}</span>
                          <span className="inline-flex items-center gap-1"><Boxes size={11} className="shrink-0" /> OC: {recepcion.ordenCompra || '—'}</span>
                          <span>Recibido: {recepcion.fecha ? new Date(`${recepcion.fecha}T00:00:00`).toLocaleDateString('es-CL') : '—'}</span>
                        </p>
                      );
                    })()}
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

          {destZone && <CellPicker zoneKey={destZone} value={destCell} onChange={setDestCell} zoneCellsByKey={zoneCellsByKey} zones={zones} />}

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
        description={`Se moverán ${selectedIds.length} material(es) a ${fmtUbicacion(nuevaUbicacion)}.${observaciones ? ` Observación: ${observaciones}` : ''}`}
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

// calibración GPS (admin-only). la bodega no es un rectángulo, así que además
// de los 4 puntos sembrados por la migración se pueden agregar los que hagan
// falta — más puntos por el perímetro mejoran el ajuste (lib/geo/affineTransform.js).
//
// no usa watchPosition (falla en algunos navegadores móviles, a veces ni
// dispara el callback). en cambio pide getCurrentPosition varias veces y se
// queda con la de mejor accuracy — la primera lectura suele ser triangulación
// WiFi (rápida pero puede errar 100+ metros), el chip GPS tarda unos segundos
// en afirmarse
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
          // otros errores puntuales se ignoran, el siguiente intento puede andar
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

  // solo avisa (no bloquea) ante un posible error de dedo. umbral chico a
  // propósito: el GPS ya tiene 20-50m de margen propio, un umbral más grande
  // confundiría puntos que en la realidad están bien separados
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

// alternativa a CalibracionModal: el admin camina el borde del patio con el
// GPS activo y la app arma el polígono a partir del recorrido. resolver la
// zona contra este polígono (resolveZoneFromGpsPolygons) no necesita ninguna
// transformación, compara el punto GPS directo — útil cuando el predio no
// tiene esquinas accesibles para calibrar por puntos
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
    // si seguía caminando, frena solo — no hace falta tocar "Terminar" antes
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

  // normaliza lat/lng a un cuadrado 0-200, solo para verificar la forma, no a escala real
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
const MAX_RACKS = 60;
const ZONE_KIND_OPTIONS = [
  { value: 'material', label: 'Patio de material (destino de materiales)' },
  { value: 'contenedor', label: 'Contenedor con racks (adentro de un patio)' },
  { value: 'no-material', label: 'Área de terceros (solo referencia, ej. Gasco)' },
  { value: 'building', label: 'Edificio/instalación (solo referencia)' },
];

// define la identidad acá; el POST real pasa recién al apretar "Guardar" en
// la barra de edición, junto con la forma. hasta entonces es un cuadrado default
function NuevaZonaModal({ existingKeys, parentOptions, onConfirm, onClose }) {
  const [zoneKey, setZoneKey] = useState('');
  const [label, setLabel] = useState('');
  const [labelTouched, setLabelTouched] = useState(false);
  const [group, setGroup] = useState('OTRO');
  const [kind, setKind] = useState('material');
  const [parentZoneKey, setParentZoneKey] = useState('');
  const [racks, setRacks] = useState('');

  const isContenedor = kind === 'contenedor';
  const keyUpper = zoneKey.trim().toUpperCase();
  const keyError = keyUpper && !ZONE_KEY_RE.test(keyUpper)
    ? 'Solo letras, números, "-" o "_" (máx 30 caracteres)'
    : (existingKeys.includes(keyUpper) ? 'Ya existe un patio con esa clave' : null);
  const racksNum = Number(racks);
  const racksError = isContenedor && racks !== '' && (!Number.isInteger(racksNum) || racksNum < 1 || racksNum > MAX_RACKS)
    ? `Tiene que ser un número entero entre 1 y ${MAX_RACKS}`
    : null;
  const canSubmit = keyUpper && !keyError && (label.trim() || keyUpper)
    && (!isContenedor || (parentZoneKey && racks !== '' && !racksError));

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
        {isContenedor && (
          <>
            <Field label="Patio al que pertenece" required hint="El contenedor aparece recién cuando se zoomea este patio en el mapa.">
              <Select value={parentZoneKey} onChange={(e) => setParentZoneKey(e.target.value)} options={parentOptions} placeholder="Elige el patio…" />
            </Field>
            <Field label="Cantidad de racks" required error={racksError} hint="El número exacto de racks que tiene este contenedor de verdad — no se adivina por la forma.">
              <TextInput type="number" min="1" max={MAX_RACKS} step="1" value={racks} onChange={(e) => setRacks(e.target.value)} placeholder="Ej: 8" />
            </Field>
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon={Plus}
            disabled={!canSubmit}
            onClick={() => onConfirm({
              zoneKey: keyUpper, label: label.trim() || keyUpper, group, kind,
              racks: isContenedor ? racksNum : null, parentZoneKey: isContenedor ? parentZoneKey : null,
            })}
          >
            Agregar al mapa
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// renombrar cambia la clave real guardada en cada material, por eso pide
// confirmación explícita — no es solo un texto cosmético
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

// deja fijar (o borrar, volviendo a la grilla automática) la cantidad exacta
// de celdas/racks de un patio o contenedor ya existente
function EditarCeldasModal({ zone, onConfirm, onClose }) {
  const isContenedor = zone?.kind === 'contenedor';
  const [racks, setRacks] = useState(zone?.racks ? String(zone.racks) : '');
  const [saving, setSaving] = useState(false);

  const racksNum = Number(racks);
  const racksError = racks !== '' && (!Number.isInteger(racksNum) || racksNum < 1 || racksNum > MAX_RACKS)
    ? `Tiene que ser un número entero entre 1 y ${MAX_RACKS}`
    : null;
  // en un contenedor los racks son obligatorios — no hay grilla automática a la que volver
  const canSubmit = !racksError && (!isContenedor || racks !== '');

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await onConfirm(racks === '' ? null : racksNum);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="md" title={`Celdas de "${zone?.key}"`}>
      <div className="space-y-4">
        <Field
          label={isContenedor ? 'Cantidad de racks' : 'Cantidad exacta de celdas'}
          required={isContenedor}
          error={racksError}
          hint={isContenedor
            ? 'Cuántos racks tiene este contenedor.'
            : 'Dejalo vacío para volver a la grilla automática (según la forma del patio).'}
        >
          <TextInput
            type="number"
            min="1"
            max={MAX_RACKS}
            step="1"
            value={racks}
            onChange={(e) => setRacks(e.target.value)}
            placeholder={isContenedor ? 'Ej: 8' : 'Ej: 10 (vacío = automático)'}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon={Boxes} disabled={!canSubmit} loading={saving} onClick={handleSubmit}>
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// muestra el puntaje de cada patio trazado (distancia al centro / radio) para
// tu posición actual — sirve para detectar un trazado corrido o demasiado grande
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
