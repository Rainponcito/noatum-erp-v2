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
