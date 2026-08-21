import { useState, useEffect, useCallback } from 'react';
import { authService } from '@/lib/services/authService';

export function useAuth() {
  const [user, setUser] = useState(null);

  // localStorage es solo para pintar rápido; la identidad real la da el
  // servidor vía la cookie httpOnly. Importa en dispositivos compartidos
  // (tablets de bodega) donde puede cambiar quién está logueado.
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

  // poll cada 5s para que un cierre de sesión forzado desde Admin (cambio de
  // rol/contraseña) se note sin esperar a que la persona cambie de pestaña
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
