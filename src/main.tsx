import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase.ts';
import {
  loadCloudAccountAndProfiles,
  removeCloudProfile,
  saveCloudProfile,
  sanitizeProfileForCloud,
  type CloudProfilePayload,
} from './cloudProfiles.ts';
import {
  downloadVisualChartPng,
  exportExcelWorkbook,
  renderVisualReportToCanvas,
  type ExportProfileContext,
} from './exporters.ts';

export interface QuantoBridgeAPI {
  isAuthReady: () => boolean;
  getUser: () => {
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  } | null;
  onAuthChange: (cb: (user: ReturnType<QuantoBridgeAPI['getUser']>) => void) => () => void;
  signInWithGoogle: () => Promise<ReturnType<QuantoBridgeAPI['getUser']>>;
  signOutUser: () => Promise<void>;
  loadCloudProfiles: () => Promise<{ activeProfileId: string | null; profiles: CloudProfilePayload[] }>;
  saveCloudProfile: (profile: Partial<CloudProfilePayload>) => Promise<CloudProfilePayload>;
  deleteCloudProfile: (profileId: string) => Promise<void>;
  sanitizeProfile: (profile: Partial<CloudProfilePayload>) => CloudProfilePayload;
  exportExcel: (ctx: ExportProfileContext) => void;
  renderChartPreview: (canvas: HTMLCanvasElement, ctx: ExportProfileContext) => void;
  downloadChartPng: (ctx: ExportProfileContext) => void;
}

let currentUser: User | null = null;
let authReady = false;
const listeners = new Set<(user: ReturnType<QuantoBridgeAPI['getUser']>) => void>();

function mapUser(u: User | null) {
  if (!u) return null;
  return {
    uid: u.uid,
    displayName: u.displayName || u.email?.split('@')[0] || 'Explorador Quanto',
    email: u.email || '',
    photoURL: u.photoURL || '',
  };
}

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  authReady = true;
  const mapped = mapUser(user);
  listeners.forEach((cb) => {
    try {
      cb(mapped);
    } catch (err) {
      console.error('Auth listener error:', err);
    }
  });
});

const bridge: QuantoBridgeAPI = {
  isAuthReady: () => authReady,
  getUser: () => mapUser(currentUser),
  onAuthChange: (cb) => {
    listeners.add(cb);
    if (authReady) cb(mapUser(currentUser));
    return () => listeners.delete(cb);
  },
  signInWithGoogle: async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    currentUser = cred.user;
    return mapUser(cred.user);
  },
  signOutUser: async () => {
    await signOut(auth);
    currentUser = null;
  },
  loadCloudProfiles: async () => {
    if (!currentUser) throw new Error('Inicia sesión con Google para cargar perfiles en línea.');
    return loadCloudAccountAndProfiles(currentUser);
  },
  saveCloudProfile: async (profile) => {
    if (!currentUser) throw new Error('Inicia sesión con Google para guardar en la nube.');
    return saveCloudProfile(currentUser, profile);
  },
  deleteCloudProfile: async (profileId) => {
    if (!currentUser) throw new Error('Inicia sesión con Google para eliminar un perfil en línea.');
    return removeCloudProfile(currentUser, profileId);
  },
  sanitizeProfile: (profile) => sanitizeProfileForCloud(profile),
  exportExcel: (ctx) => exportExcelWorkbook(ctx),
  renderChartPreview: (canvas, ctx) => renderVisualReportToCanvas(canvas, ctx),
  downloadChartPng: (ctx) => downloadVisualChartPng(ctx),
};

declare global {
  interface Window {
    QuantoBridge?: QuantoBridgeAPI;
  }
}

window.QuantoBridge = bridge;
window.dispatchEvent(new CustomEvent('quanto-bridge-ready'));
