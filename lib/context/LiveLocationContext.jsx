'use client';
import React, { createContext, useContext, useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { fitAffineTransform, resolveZone, scoreZonesFromGpsPolygons, ZONE_SCORE_MAX, localZonePosition, applyTransform, haversineMeters } from '@/lib/geo/affineTransform';
import { WAREHOUSE_ZONES, zoneCentroid } from '@/lib/warehouseZones';
import { mapaBodegaService } from '@/lib/services/mapaBodegaService';
import { usePresenceContext } from '@/lib/context/PresenceContext';
import { useZonasRealtime } from '@/lib/hooks/useZonasRealtime';

// 2.5s / 2m: suficiente para que el punto siga a alguien caminando de
// forma fluida (a paso normal ya se movió más de 2m entre lecturas) sin
// spamear el canal de Presence con lecturas de alguien quieto.
const GPS_MIN_INTERVAL_MS = 1200;
const GPS_MIN_DISTANCE_M = 1;
// 2 lecturas buenas seguidas en el mismo patio para confirmar el cambio
// (~2.5s a la cadencia actual) — con 3 el cambio de patio se sentía lento,
// sobre todo con lecturas ruidosas intercaladas cerca de contenedores.
const GPS_HYSTERESIS_READINGS = 2;
// Dos umbrales de precisión, estilo Google Maps: el punto se MUEVE con
// cualquier lectura razonable (hasta 80m — aparece al instante con su
// círculo de incertidumbre grande y se va afinando), pero CONFIRMAR en
// qué patio estás exige una lectura buena (≤25m) — así el punto nunca
// se siente congelado esperando señal perfecta, y a la vez una lectura
// rebotada en un contenedor no te cambia de patio por error.
const GPS_MAX_ACCURACY_M = 25;
const GPS_POSITION_MAX_ACCURACY_M = 80;
// iOS/Android cortan watchPosition EN SILENCIO cuando la pantalla se
// apaga o la app pasa a segundo plano un rato — al volver, el punto
// quedaba "pegado" para siempre en la última posición sin ningún error
// visible. Si en este tiempo no llegó ninguna lectura estando el GPS
// activo, se rearma el watch solo.
const GPS_WATCHDOG_STALE_MS = 20_000;
const GPS_WATCHDOG_CHECK_MS = 10_000;

// Mismo GPS en vivo que usa el Mapa de Bodega, pero levantado a nivel de
// app — así Recepción/Chequeo/Despacho/Cambio de ubicación pueden
// mostrar "en qué patio estás" y prender el GPS sin tener que ir a esa
// pantalla. El Mapa de Bodega consume este mismo contexto en vez de
// llevar su propia copia, para que nunca haya dos watchPosition
// corriendo a la vez del mismo usuario.
const LiveLocationContext = createContext(null);

// Igual que noatum_data_snapshot en useAppData.js: guarda la última copia
// real y exitosa de las zonas/polígonos/referencias GPS para que el Mapa
// de Bodega se pueda abrir de cero sin conexión (dispositivo recién
// reiniciado en una zona sin señal, como el "mapas sin conexión" de
// Apple Maps) y siga mostrando el plano REAL editado por el admin, no
// solo la semilla hardcodeada de WAREHOUSE_ZONES que ya trae el bundle.
const MAPA_SNAPSHOT_KEY = 'noatum_mapa_bodega_snapshot';

function persistMapaSnapshot(patch) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(MAPA_SNAPSHOT_KEY);
    const prev = raw ? JSON.parse(raw) : {};
    localStorage.setItem(MAPA_SNAPSHOT_KEY, JSON.stringify({ ...prev, ...patch, savedAt: Date.now() }));
  } catch {
    // Cuota de localStorage llena — no es crítico, el snapshot es solo
    // una mejora de UX offline (ver mismo criterio en useAppData.js).
  }
}

export function LiveLocationProvider({ enabled, user, children }) {
  const { online, updatePresence } = usePresenceContext();
  const [gpsRefs, setGpsRefs] = useState([]);
  const [zonePolygons, setZonePolygons] = useState({}); // { [zoneKey]: [{lat,lng}, ...] }
  const [zonasList, setZonasList] = useState([]); // lista completa desde bodega_zonas, [] hasta el primer fetch (o si la tabla está vacía)
  const [gpsActive, setGpsActive] = useState(false);
  // Última lectura GPS propia, seteada DIRECTO en handleGpsPosition — es
  // la fuente para dibujar el punto de uno mismo en el mapa (ver más
  // abajo por qué no se usa `online` para esto).
  const [myLiveLocation, setMyLiveLocation] = useState(null);
  const watchIdRef = useRef(null);
  const lastSentRef = useRef(null);
  const zoneHistoryRef = useRef([]);
  const lastConfirmedZoneRef = useRef(null);

  // Hidrata con la última foto conocida ANTES de intentar la carga real
  // por red — mismo criterio que useAppData.js: si no hay conexión (acá
  // `enabled` directamente viene en false, ver LiveLocationProvider más
  // abajo en app/page.js), esto es lo único que puebla el mapa.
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

  // Polígonos reales trazados caminando cada patio (ver
  // TrazarZonaModal) — cuando existen, se usan en vez de la
  // transformación por puntos de referencia para decidir en qué patio
  // está una lectura GPS: no dependen de que esa calibración haya
  // logrado cuadrar bien.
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

  // bodega_zonas es la fuente de verdad EN VIVO de qué patios existen y
  // su forma (creados/renombrados/borrados/redibujados desde el Mapa de
  // Bodega, ver MapaBodegaView) — reemplaza a WAREHOUSE_ZONES para todo
  // lo que sea 'material'/'no-material'/'building'. Si la tabla todavía
  // está vacía (migración sin correr) se cae en la semilla hardcodeada,
  // igual que el resto de los datos de este contexto. Los `landmark`
  // (punto de encuentro, oficinas, etc.) siguen siendo solo del código
  // — no forman parte de este CRUD.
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

  // Varias personas pueden estar mapeando patios distintos a la vez desde
  // dispositivos separados (ver "Editar mapa" en MapaBodegaView) — sin
  // esto, cada quien solo veía lo que guardó otro recién al recargar la
  // página. Con Realtime, en cuanto alguien guarda un patio (o termina
  // de trazarlo caminando), aparece solo en la pantalla de los demás.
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

  // Calibración automática derivada de los patios trazados caminando:
  // cada patio trazado aporta un par de correspondencia (centroide del
  // polígono GPS real caminado ↔ centroide de su dibujo en el plano).
  // Con 3+ patios trazados no colineales, eso alcanza para ajustar la
  // misma transformación afín GPS→plano que la calibración por puntos —
  // sin ese paso extra, quien solo trazó patios (sin marcar puntos de
  // referencia) quedaba sin transformación continua: su punto en vivo
  // solo podía "saltar" al centro del patio detectado en vez de seguirlo
  // caminando, y desaparecía por completo fuera de los patios trazados.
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

  // La calibración por puntos explícita (parado en esquinas conocidas)
  // sigue teniendo prioridad si existe — es una medición directa; la
  // derivada de centroides es la red de respaldo automática.
  const transform = pointsTransform || derivedTransform;

  const handleGpsPosition = useCallback((pos) => {
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;

    // Solo se descarta la basura total (>80m) — el resto SIEMPRE mueve el
    // punto, aunque sea impreciso, igual que Google Maps: mejor un punto
    // al instante con círculo de incertidumbre grande que "buscando
    // señal" eterno. La precisión de la lectura decide más abajo si
    // además puede confirmar el patio o solo mover el punto.
    if (Number.isFinite(accuracy) && accuracy > GPS_POSITION_MAX_ACCURACY_M) return;
    const goodForZone = !Number.isFinite(accuracy) || accuracy <= GPS_MAX_ACCURACY_M;

    const now = Date.now();
    const last = lastSentRef.current;
    if (last && now - last.at < GPS_MIN_INTERVAL_MS && haversineMeters(lat, lng, last.lat, last.lng) < GPS_MIN_DISTANCE_M) {
      return;
    }
    lastSentRef.current = { lat, lng, at: now };

    // EN QUÉ PATIO estás: primero contra los polígonos reales caminados
    // (comparación GPS directa, lo más confiable) y si no cae en ninguno,
    // por posición proyectada en el plano.
    // DÓNDE se dibuja el punto, en orden de precisión:
    //   1. Si estás dentro de un patio trazado → mapeo local dentro del
    //      dibujo de ESE patio (te sigue por dentro y nunca aparece
    //      dibujado sobre el patio de al lado, aunque el layout dibujado
    //      esté "a ojo" respecto al predio real).
    //   2. Fuera de patios trazados → posición continua proyectada con la
    //      transformación global (por puntos o derivada de los trazados).
    //   3. Sin transformación → centro del patio detectado, último respaldo.
    const zoneScores = scoreZonesFromGpsPolygons(lat, lng, zonePolygons);
    let resolved = zoneScores.length > 0 && zoneScores[0].score <= ZONE_SCORE_MAX ? zoneScores[0].key : null;
    // Pegajosidad: si ya hay un patio confirmado y sigue siendo un
    // candidato razonable, otro patio solo se lo puede quitar ganándole
    // con claridad (20% mejor puntaje) — sin esto, parado justo entre
    // dos trazados que se pisan, el patio mostrado va y viene con cada
    // lectura ruidosa.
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
    // Si acá `resolved` sigue null, la persona está parada fuera de
    // todos los patios ya trazados/calibrados (ej. entre dos patios, o
    // en un patio que todavía nadie trazó) — se manda igual la lectura
    // (con la posición proyectada si hay transformación) en vez de
    // cortar en silencio.

    // El patio confirmado solo cambia con lecturas buenas — una lectura
    // imprecisa mueve el punto pero no puede cambiarte de patio.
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

    // El propio punto se pinta DIRECTO de este estado local — no depende
    // de que el track() de Presence viaje a Supabase y vuelva por el
    // canal de realtime (ida y vuelta de red, sujeto a latencia y a los
    // límites de frecuencia de Presence) solo para que la persona se vea
    // a sí misma moverse. updatePresence() sigue mandándose igual, para
    // que el resto de la gente conectada te vea en su pantalla.
    setMyLiveLocation(locationPatch);
    updatePresence(locationPatch);
  }, [transform, zonePolygons, effectiveZones, getEffectiveZoneByKey, updatePresence]);

  // El watch se registra UNA vez pero el callback real vive en un ref —
  // así siempre corre la versión más nueva de handleGpsPosition (con los
  // patios/calibración vigentes), en vez de la que existía al apretar el
  // botón. Sin esto, trazar o guardar un patio con el GPS ya activo
  // dejaba el watch enganchado a datos viejos.
  const gpsHandlerRef = useRef(null);
  gpsHandlerRef.current = handleGpsPosition;
  const lastReadingAtRef = useRef(0);

  const startWatch = useCallback((onError) => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
    lastReadingAtRef.current = Date.now();

    // Primero UN pedido rápido con maximumAge alto — puede devolver una
    // posición de hasta 15s de antigüedad, pero eso es lo que hace que el
    // punto aparezca AL TIRO en vez de esperar un fix satelital nuevo.
    // El seguimiento de verdad es el watchPosition de abajo, que SIEMPRE
    // pide fresco (maximumAge: 0): con maximumAge alto en el watch
    // continuo, el navegador podía seguir devolviendo esa misma posición
    // cacheada varias lecturas seguidas mientras la persona ya se había
    // movido — el punto quedaba mostrando dónde estabas hace un rato
    // (ej. caminaste de un patio a otro y el punto se quedó en el
    // primero) en vez de dónde estás ahora.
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

  // Vigilante anti-"punto pegado": iOS/Android matan watchPosition en
  // silencio al apagar la pantalla o mandar el navegador a segundo plano
  // — sin error, sin evento, simplemente dejan de llegar lecturas y el
  // punto queda congelado donde estaba. Se chequea periódicamente y al
  // volver la pestaña a primer plano: si el GPS figura activo pero hace
  // rato que no llega nada, se rearma el watch de cero.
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

  // El GPS nunca debe seguir corriendo de fondo más allá de la sesión —
  // se apaga solo si la presencia se desconecta (logout, offline, etc.)
  // o al desmontar el provider.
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
  // La propia posición se lee de myLiveLocation (local, directa) mientras
  // el GPS esté activo — myPresence sigue siendo la fuente para "marcar mi
  // ubicación" a mano (source:'manual', eso sí pasa solo por Presence) y
  // como respaldo si por lo que sea todavía no llegó ninguna lectura GPS.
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
