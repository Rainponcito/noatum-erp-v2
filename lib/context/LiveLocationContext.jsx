'use client';
import React, { createContext, useContext, useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { fitAffineTransform, resolveZone, scoreZonesFromGpsPolygons, ZONE_SCORE_MAX, localZonePosition, applyTransform, haversineMeters } from '@/lib/geo/affineTransform';
import { WAREHOUSE_ZONES, zoneCentroid } from '@/lib/warehouseZones';
import { mapaBodegaService } from '@/lib/services/mapaBodegaService';
import { usePresenceContext } from '@/lib/context/PresenceContext';
import { useZonasRealtime } from '@/lib/hooks/useZonasRealtime';

// 2.5s / 2m: sigue a alguien caminando sin spamear Presence si está quieto.
const GPS_MIN_INTERVAL_MS = 1200;
const GPS_MIN_DISTANCE_M = 1;
// 2 lecturas seguidas para confirmar cambio de patio. Con 3 se sentía
// lento, sobre todo con ruido cerca de contenedores.
const GPS_HYSTERESIS_READINGS = 2;
// Dos umbrales: el punto se mueve con cualquier lectura razonable (<=80m),
// pero confirmar el patio exige <=25m — así una lectura rebotada no te cambia de patio.
const GPS_MAX_ACCURACY_M = 25;
const GPS_POSITION_MAX_ACCURACY_M = 80;
// iOS/Android matan watchPosition en silencio al apagar pantalla o pasar
// a segundo plano — el punto queda pegado sin ningún error visible. Si no
// llega nada en este tiempo con el GPS activo, se rearma el watch solo.
const GPS_WATCHDOG_STALE_MS = 20_000;
const GPS_WATCHDOG_CHECK_MS = 10_000;

// GPS en vivo del Mapa de Bodega, levantado a nivel de app para que otras
// pantallas (Recepción, Chequeo, Despacho...) también puedan mostrar el
// patio actual sin ir al mapa. Un solo watchPosition por usuario.
const LiveLocationContext = createContext(null);

// Igual que noatum_data_snapshot en useAppData.js: cachea la última copia
// buena de zonas/polígonos/refs GPS para poder abrir el mapa offline sin
// caer en la semilla hardcodeada de WAREHOUSE_ZONES.
const MAPA_SNAPSHOT_KEY = 'noatum_mapa_bodega_snapshot';

function persistMapaSnapshot(patch) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(MAPA_SNAPSHOT_KEY);
    const prev = raw ? JSON.parse(raw) : {};
    localStorage.setItem(MAPA_SNAPSHOT_KEY, JSON.stringify({ ...prev, ...patch, savedAt: Date.now() }));
  } catch {
    // localStorage lleno — no es crítico, el snapshot es solo UX offline.
  }
}

export function LiveLocationProvider({ enabled, user, children }) {
  const { online, updatePresence } = usePresenceContext();
  const [gpsRefs, setGpsRefs] = useState([]);
  const [zonePolygons, setZonePolygons] = useState({}); // { [zoneKey]: [{lat,lng}, ...] }
  const [zonasList, setZonasList] = useState([]); // lista completa desde bodega_zonas, [] hasta el primer fetch (o si la tabla está vacía)
  const [gpsActive, setGpsActive] = useState(false);
  // Última lectura GPS propia — fuente del punto propio en el mapa (no `online`, ver abajo).
  const [myLiveLocation, setMyLiveLocation] = useState(null);
  const watchIdRef = useRef(null);
  const lastSentRef = useRef(null);
  const zoneHistoryRef = useRef([]);
  const lastConfirmedZoneRef = useRef(null);

  // Hidrata con el snapshot antes de intentar la carga real por red — si
  // no hay conexión (enabled=false), esto es lo único que puebla el mapa.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(MAPA_SNAPSHOT_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (Array.isArray(snap.zonasList) && snap.zonasList.length) setZonasList(snap.zonasList);
      if (snap.zonePolygons && typeof snap.zonePolygons === 'object') setZonePolygons(snap.zonePolygons);
      if (Array.isArray(snap.gpsRefs)) setGpsRefs(snap.gpsRefs);
    } catch {
      // Snapshot corrupto/inexistente: se sigue con la semilla hardcodeada de siempre.
    }
  }, []);

  const refreshGpsRefs = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await mapaBodegaService.getReferenciasGps();
      const list = Array.isArray(data) ? data : [];
      setGpsRefs(list);
      persistMapaSnapshot({ gpsRefs: list });
    } catch {
      // Silencioso: sin esto solo no hay GPS en vivo, el resto de la app sigue igual.
    }
  }, [enabled]);

  // Polígonos trazados caminando cada patio (ver TrazarZonaModal) — cuando
  // existen, se usan en vez de la calibración por puntos para decidir el patio.
  const refreshZonePolygons = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await mapaBodegaService.getZonaPoligonos();
      const byKey = {};
      for (const row of Array.isArray(data) ? data : []) {
        if (row?.zone_key && Array.isArray(row.puntos)) byKey[row.zone_key] = row.puntos;
      }
      setZonePolygons(byKey);
      persistMapaSnapshot({ zonePolygons: byKey });
    } catch {
      // Silencioso: sin esto se sigue usando la calibración por puntos de referencia.
    }
  }, [enabled]);

  // bodega_zonas es la fuente de verdad en vivo (creado/renombrado/borrado
  // desde MapaBodegaView), reemplaza a WAREHOUSE_ZONES para
  // material/no-material/building. Tabla vacía -> cae en la semilla
  // hardcodeada. Los `landmark` siguen siendo solo del código, fuera de este CRUD.
  const refreshZonas = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await mapaBodegaService.getZonas();
      if (Array.isArray(data) && data.length > 0) {
        const mapped = data.map((row) => ({
          key: row.zone_key,
          label: row.label,
          descripcion: row.descripcion,
          group: row.group_key,
          kind: row.kind,
          points: row.puntos,
          racks: row.racks,
          parentZoneKey: row.parent_zone_key,
        }));
        setZonasList(mapped);
        persistMapaSnapshot({ zonasList: mapped });
      }
    } catch {
      // Silencioso: sin esto se sigue usando la semilla hardcodeada de respaldo.
    }
  }, [enabled]);

  useEffect(() => { refreshGpsRefs(); }, [refreshGpsRefs]);
  useEffect(() => { refreshZonePolygons(); }, [refreshZonePolygons]);
  useEffect(() => { refreshZonas(); }, [refreshZonas]);

  // Varias personas pueden mapear patios distintos a la vez desde
  // dispositivos separados — sin Realtime, cada quien veía los cambios de otro recién al recargar.
  const handleZonasRealtimeChange = useCallback(() => {
    refreshZonas();
    refreshZonePolygons();
  }, [refreshZonas, refreshZonePolygons]);
  useZonasRealtime({ enabled, onChange: handleZonasRealtimeChange });

  const effectiveZones = useMemo(() => {
    const base = zonasList.length > 0 ? zonasList : WAREHOUSE_ZONES.filter((z) => z.points);
    const landmarks = WAREHOUSE_ZONES.filter((z) => z.kind === 'landmark');
    return [...base, ...landmarks];
  }, [zonasList]);
  const getEffectiveZoneByKey = useCallback(
    (key) => effectiveZones.find((z) => z.key === key) || null,
    [effectiveZones]
  );

  const pointsTransform = useMemo(() => fitAffineTransform(gpsRefs), [gpsRefs]);
  const calibratedCount = gpsRefs.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).length;
  const tracedZoneCount = Object.keys(zonePolygons).length;

  // Calibración automática a partir de los patios trazados: cada trazado
  // aporta un par centroide-GPS <-> centroide-dibujo. Con 3+ patios no
  // colineales alcanza para la misma transformación afín que la
  // calibración por puntos. Sin esto, quien solo trazó patios (sin marcar
  // puntos de referencia) no tenía transformación continua: el punto solo
  // saltaba al centro del patio y desaparecía fuera de los trazados.
  const derivedTransform = useMemo(() => {
    const refs = [];
    for (const [zoneKey, puntos] of Object.entries(zonePolygons)) {
      if (!Array.isArray(puntos) || puntos.length < 3) continue;
      const zone = effectiveZones.find((z) => z.key === zoneKey && z.points);
      if (!zone) continue;
      const lat = puntos.reduce((s, p) => s + p.lat, 0) / puntos.length;
      const lng = puntos.reduce((s, p) => s + p.lng, 0) / puntos.length;
      const c = zoneCentroid(zone);
      refs.push({ lat, lng, map_x: c.x, map_y: c.y });
    }
    return fitAffineTransform(refs);
  }, [zonePolygons, effectiveZones]);

  // La calibración por puntos (esquinas conocidas) tiene prioridad si existe;
  // la derivada de centroides es el respaldo automático.
  const transform = pointsTransform || derivedTransform;

  const handleGpsPosition = useCallback((pos) => {
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;

    // Solo se descarta la basura total (>80m); el resto siempre mueve el
    // punto aunque sea impreciso — mejor eso que "buscando señal" eterno.
    if (Number.isFinite(accuracy) && accuracy > GPS_POSITION_MAX_ACCURACY_M) return;
    const goodForZone = !Number.isFinite(accuracy) || accuracy <= GPS_MAX_ACCURACY_M;

    const now = Date.now();
    const last = lastSentRef.current;
    if (last && now - last.at < GPS_MIN_INTERVAL_MS && haversineMeters(lat, lng, last.lat, last.lng) < GPS_MIN_DISTANCE_M) {
      return;
    }
    lastSentRef.current = { lat, lng, at: now };

    // Patio: primero contra los polígonos caminados (más confiable), si
    // no cae en ninguno, por posición proyectada.
    // Dónde se dibuja el punto, en orden:
    //   1. Dentro de un patio trazado -> mapeo local dentro de ESE dibujo.
    //   2. Fuera de trazados -> proyección con la transformación global.
    //   3. Sin transformación -> centro del patio detectado.
    const zoneScores = scoreZonesFromGpsPolygons(lat, lng, zonePolygons);
    let resolved = zoneScores.length > 0 && zoneScores[0].score <= ZONE_SCORE_MAX ? zoneScores[0].key : null;
    // Pegajosidad: el patio confirmado solo se pierde si otro gana con 20%
    // mejor puntaje — si no, entre dos trazados que se pisan el patio salta con cada lectura.
    const currentZone = lastConfirmedZoneRef.current;
    if (resolved && currentZone && resolved !== currentZone) {
      const currentEntry = zoneScores.find((s) => s.key === currentZone);
      if (currentEntry && currentEntry.score <= ZONE_SCORE_MAX && zoneScores[0].score > currentEntry.score * 0.8) {
        resolved = currentZone;
      }
    }
    let mapX = null;
    let mapY = null;
    if (resolved) {
      const zone = getEffectiveZoneByKey(resolved);
      const local = zone?.points ? localZonePosition(lat, lng, zonePolygons[resolved], zone.points) : null;
      if (local) {
        mapX = local.mapX;
        mapY = local.mapY;
      }
    }
    if (mapX == null && transform) {
      const applied = applyTransform(transform, lat, lng);
      mapX = applied.mapX;
      mapY = applied.mapY;
      if (!resolved) resolved = resolveZone(mapX, mapY, effectiveZones);
    }
    if (mapX == null && resolved) {
      const centroid = zoneCentroid(getEffectiveZoneByKey(resolved) || {});
      mapX = centroid.x;
      mapY = centroid.y;
    }
    // resolved null acá = fuera de todos los patios trazados/calibrados —
    // se manda igual la lectura en vez de cortar en silencio.

    // El patio confirmado solo cambia con lecturas buenas; una imprecisa mueve el punto nomás.
    let consistent = false;
    if (goodForZone) {
      zoneHistoryRef.current = [...zoneHistoryRef.current, resolved].slice(-GPS_HYSTERESIS_READINGS);
      consistent = zoneHistoryRef.current.length === GPS_HYSTERESIS_READINGS &&
        zoneHistoryRef.current.every((z) => z === resolved);
      if (consistent) lastConfirmedZoneRef.current = resolved;
    }

    const locationPatch = {
      lat, lng, mapX, mapY, accuracy,
      zone: consistent ? resolved : lastConfirmedZoneRef.current,
      source: 'gps',
      weakSignal: !goodForZone,
      updatedAt: Date.now(),
    };

    // El propio punto se pinta directo de este estado local, sin esperar
    // el viaje ida-vuelta de Presence por Supabase. updatePresence() se
    // manda igual para que el resto de la gente conectada te vea.
    setMyLiveLocation(locationPatch);
    updatePresence(locationPatch);
  }, [transform, zonePolygons, effectiveZones, getEffectiveZoneByKey, updatePresence]);

  // El watch se registra una vez pero el callback vive en un ref, así
  // siempre corre la versión más nueva de handleGpsPosition — si no,
  // trazar un patio con el GPS ya activo dejaba el watch con datos viejos.
  const gpsHandlerRef = useRef(null);
  gpsHandlerRef.current = handleGpsPosition;
  const lastReadingAtRef = useRef(0);

  const startWatch = useCallback((onError) => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
    lastReadingAtRef.current = Date.now();

    // Primer pedido rápido con maximumAge alto (hasta 15s viejo) para que
    // el punto aparezca al tiro. El watch de abajo pide siempre fresco
    // (maximumAge: 0) — con maximumAge alto ahí, el navegador repetía la
    // misma lectura cacheada mientras la persona ya había cambiado de patio.
    navigator.geolocation.getCurrentPosition(
      (pos) => { lastReadingAtRef.current = Date.now(); gpsHandlerRef.current?.(pos); },
      () => {}, // si falla, no pasa nada — el watch de abajo igual va a traer una lectura fresca
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 5000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        lastReadingAtRef.current = Date.now();
        gpsHandlerRef.current?.(pos);
      },
      (err) => onError?.(`No se pudo obtener tu ubicación: ${err.message}`),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, []);

  const toggleGps = useCallback((onError) => {
    if (gpsActive) {
      if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setGpsActive(false);
      setMyLiveLocation(null);
      return;
    }
    if (!navigator.geolocation) {
      onError?.('Este navegador no soporta geolocalización.');
      return;
    }
    zoneHistoryRef.current = [];
    lastSentRef.current = null;
    lastConfirmedZoneRef.current = null;
    startWatch(onError);
    setGpsActive(true);
  }, [gpsActive, startWatch]);

  // Vigilante anti-"punto pegado": mismo bug de iOS/Android de más arriba.
  // Chequea cada rato y al volver a primer plano; si el GPS está activo
  // pero no llegó nada hace rato, rearma el watch de cero.
  useEffect(() => {
    if (!gpsActive) return undefined;
    const restartIfStale = () => {
      if (Date.now() - lastReadingAtRef.current > GPS_WATCHDOG_STALE_MS) startWatch();
    };
    const handleVisible = () => {
      if (document.visibilityState === 'visible') restartIfStale();
    };
    const timer = setInterval(restartIfStale, GPS_WATCHDOG_CHECK_MS);
    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, [gpsActive, startWatch]);

  // Se apaga solo si la presencia se desconecta (logout, offline) o al desmontar el provider.
  useEffect(() => {
    if (!enabled && watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setGpsActive(false);
    }
  }, [enabled]);

  useEffect(() => () => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  const myPresence = online.find((u) => u.username === user?.username) || null;
  // myLiveLocation manda mientras el GPS esté activo; myPresence es el
  // respaldo (y la fuente de "marcar ubicación" manual, source:'manual').
  const myLocation = myLiveLocation || myPresence;

  const value = useMemo(() => ({
    gpsActive,
    toggleGps,
    transform,
    calibratedCount,
    gpsRefs,
    refreshGpsRefs,
    zonePolygons,
    refreshZonePolygons,
    tracedZoneCount,
    effectiveZones,
    refreshZonas,
    myLiveLocation,
    myZone: myLocation?.zone || null,
    myZoneSource: myLocation?.source || null,
    myZoneUpdatedAt: myLocation?.updatedAt || null,
    myGpsAccuracy: myLocation?.source === 'gps' ? myLocation?.accuracy ?? null : null,
    myGpsWeakSignal: myLocation?.source === 'gps' ? !!myLocation?.weakSignal : false,
  }), [
    gpsActive, toggleGps, transform, calibratedCount, gpsRefs, refreshGpsRefs, zonePolygons, refreshZonePolygons,
    tracedZoneCount, effectiveZones, refreshZonas, myLocation, myLiveLocation,
  ]);

  return <LiveLocationContext.Provider value={value}>{children}</LiveLocationContext.Provider>;
}

export function useLiveLocation() {
  return useContext(LiveLocationContext) || {
    gpsActive: false,
    toggleGps: () => {},
    transform: null,
    calibratedCount: 0,
    gpsRefs: [],
    refreshGpsRefs: () => {},
    zonePolygons: {},
    refreshZonePolygons: () => {},
    tracedZoneCount: 0,
    effectiveZones: WAREHOUSE_ZONES,
    refreshZonas: () => {},
    myLiveLocation: null,
    myZone: null,
    myZoneSource: null,
    myZoneUpdatedAt: null,
    myGpsAccuracy: null,
    myGpsWeakSignal: false,
  };
}
