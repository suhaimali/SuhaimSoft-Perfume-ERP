import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { isTokenExpired } from '../utils/token';
import { toast } from '../utils/toast';
import { AuthContext } from './useAuth';

function getInitialAuthState() {
  const token = localStorage.getItem('access_token');
  const refreshToken = localStorage.getItem('refresh_token');

  if (!token && !refreshToken) {
    return { user: null, needsVerify: false };
  }

  if ((!token || isTokenExpired(token)) && (!refreshToken || isTokenExpired(refreshToken))) {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    return { user: null, needsVerify: false };
  }

  try {
    const stored = localStorage.getItem('user');
    return { user: stored ? JSON.parse(stored) : null, needsVerify: true };
  } catch {
    return { user: null, needsVerify: true };
  }
}

export function AuthProvider({ children }) {
  const [initial] = useState(getInitialAuthState);
  const [user, setUser] = useState(initial.user);
  const [loading, setLoading] = useState(initial.needsVerify);

  useEffect(() => {
    if (!initial.needsVerify) return;
    let active = true;

    api
      .get('/auth/profile')
      .then((res) => {
        if (!active) return;
        const u = res.data.data.user;
        setUser(u);
        localStorage.setItem('user', JSON.stringify(u));
      })
      .catch((err) => {
        if (!active) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          setUser(null);
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
          localStorage.removeItem('user');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initial.needsVerify]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    const { user: userData, tokens } = data.data;
    localStorage.setItem('access_token', tokens.access);
    localStorage.setItem('refresh_token', tokens.refresh);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore logout error if token already expired
    }
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    setUser(null);
    toast.success('Logged out successfully!');
  };

  const can = (permissionKey) => {
    if (!user) return false;
    if (user.isMasterAdmin) return true;
    if (!user.permissions) return false;
    return user.permissions.includes(permissionKey);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, can }}>
      {children}
    </AuthContext.Provider>
  );
}
