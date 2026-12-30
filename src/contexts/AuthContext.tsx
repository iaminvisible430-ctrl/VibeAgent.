import React, { createContext, useContext, useState } from 'react';
import { upsertUserProfile } from '../lib/accountsService.ts';

export interface WorkspaceUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
}

interface AuthContextValue {
  user: WorkspaceUser | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWorkspace: (displayName?: string, email?: string) => Promise<WorkspaceUser>;
  signOutUser: () => Promise<void>;
}

const STORAGE_USER_KEY = 'vibeagent_workspace_user';
const STORAGE_SIGNED_OUT_KEY = 'vibeagent_workspace_signed_out';

const DEFAULT_WORKSPACE_USER: WorkspaceUser = {
  uid: 'vibe_workspace_owner',
  displayName: 'Workspace Owner',
  email: 'owner@vibeagent.local',
  photoURL: '',
};

function readInitialWorkspaceUser(): WorkspaceUser | null {
  try {
    if (typeof window === 'undefined') return DEFAULT_WORKSPACE_USER;
    if (window.localStorage.getItem(STORAGE_SIGNED_OUT_KEY) === '1') {
      return null;
    }
    const raw = window.localStorage.getItem(STORAGE_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceUser>;
      if (parsed && typeof parsed.uid === 'string' && parsed.uid.trim()) {
        const user: WorkspaceUser = {
          uid: parsed.uid.trim(),
          displayName: (parsed.displayName || 'Workspace Owner').trim(),
          email: (parsed.email || 'owner@vibeagent.local').trim(),
          photoURL: parsed.photoURL || '',
        };
        void upsertUserProfile(user);
        return user;
      }
    }
    window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(DEFAULT_WORKSPACE_USER));
    void upsertUserProfile(DEFAULT_WORKSPACE_USER);
    return DEFAULT_WORKSPACE_USER;
  } catch {
    return DEFAULT_WORKSPACE_USER;
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<WorkspaceUser | null>(() => readInitialWorkspaceUser());
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const signInWorkspace = async (displayName?: string, email?: string): Promise<WorkspaceUser> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      let existing: Partial<WorkspaceUser> = {};
      try {
        const raw = window.localStorage.getItem(STORAGE_USER_KEY);
        if (raw) existing = JSON.parse(raw);
      } catch {
        // Ignore storage read error
      }

      const nextUser: WorkspaceUser = {
        uid: existing.uid || DEFAULT_WORKSPACE_USER.uid,
        displayName: (displayName?.trim() || existing.displayName || DEFAULT_WORKSPACE_USER.displayName).slice(0, 80),
        email: (email?.trim() || existing.email || DEFAULT_WORKSPACE_USER.email).slice(0, 160),
        photoURL: '',
      };

      try {
        window.localStorage.removeItem(STORAGE_SIGNED_OUT_KEY);
        window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(nextUser));
      } catch {
        // Ignore storage write error
      }
      await upsertUserProfile(nextUser);
      setUser(nextUser);
      return nextUser;
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to open local workspace.');
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async (): Promise<void> => {
    setAuthError(null);
    try {
      window.localStorage.setItem(STORAGE_SIGNED_OUT_KEY, '1');
    } catch {
      // Ignore
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady: true,
        signingIn,
        authError,
        clearAuthError: () => setAuthError(null),
        signInWorkspace,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
