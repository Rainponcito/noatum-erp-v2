import { useState, useEffect, useCallback } from 'react';
import { authService } from '@/lib/services/authService';

export function useAuth() {
  const [user, setUser] = useState(null);

  // El localStorage solo sirve para pintar algo al instante — la
  // identidad real es la que diga el servidor según la cookie
  // httpOnly session_token. Sin esto, un dispositivo compartido (ej.
  // una tablet de bodega) puede quedar mostrando el nombre de quien
  // abrió la pestaña aunque después OTRA persona haya iniciado sesión
  // en ese mismo navegador — las acciones ya se registran a nombre de
  // quien esté realmente autenticado, pero la pantalla no se enteraba.
  const syncWithServer = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.status === 401) {
        setUser(null);
        authService.clearSession();
        return;
      }
      if (!res.ok) return;
      const { user: serverUser } = await res.json();
      if (!serverUser) return;
      setUser(serverUser);
      authService.storeSession(serverUser);
    } catch {
      // Sin red: seguir con lo que ya había en localStorage, no cerrar sesión.
    }
  }, []);

  useEffect(() => {
    const session = authService.getStoredSession();
    if (session) {
      setUser(session);
    }
    syncWithServer();
  }, [syncWithServer]);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') syncWithServer();
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [syncWithServer]);

  // Cambiar el rol (o la contraseña, o el username) de alguien desde
  // Administración de usuarios ya cierra sus sesiones activas del lado
  // del servidor (ver app/api/auth/users/route.js) — pero mientras la
  // pestaña de esa persona se queda abierta y visible, nada volvía a
  // preguntarle al servidor "¿sigo con sesión válida?" hasta que
  // cambiara de pestaña y volviera. Con esto se pregunta solo cada
  // pocos segundos, así el cierre de sesión forzado (rol/contraseña
  // cambiados) se nota casi al instante, sin depender de que la
  // persona haga algo primero.
  useEffect(() => {
    const interval = setInterval(syncWithServer, 5_000);
    return () => clearInterval(interval);
  }, [syncWithServer]);

  const login = useCallback(async (username, password) => {
    if (username && typeof username === 'object' && username.username) {
      setUser(username);
      authService.storeSession(username);
      return username;
    }
    const loggedUser = await authService.login(username, password);
    setUser(loggedUser.user);
    authService.storeSession(loggedUser.user);
    return loggedUser.user;
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    await authService.logout();
  }, []);

  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser);
    authService.storeSession(updatedUser);
  }, []);

  return { user, login, logout, updateUser };
}
