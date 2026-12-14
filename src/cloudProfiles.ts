import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export interface ProfileSettings {
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  quantumFieldIntensity: 'calm' | 'normal' | 'intense';
  autoLogHomeChat: boolean;
  dailyFreqTarget: number;
}

export interface CloudProfilePayload {
  id: string;
  name: string;
  bio: string;
  focusArea: string;
  avatarColor: 'sage' | 'indigo' | 'violet' | 'terracotta' | 'sky' | 'amber' | 'cyan';
  avatarSymbol: string;
  settings: ProfileSettings;
  buildHabits: Record<string, unknown>[];
  quitHabits: Record<string, unknown>[];
  vibrationalLog: Record<string, unknown>[];
  homeChat: Record<string, unknown>[];
  labChat: Record<string, unknown>[];
  chatHistory: Record<string, unknown>[];
}

const ALLOWED_COLORS = new Set(['sage', 'indigo', 'violet', 'terracotta', 'sky', 'amber', 'cyan']);
const ALLOWED_INTENSITY = new Set(['calm', 'normal', 'intense']);

export function sanitizeShortId(rawId: string, fallback = 'perfil_principal'): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return cleaned || fallback;
}

function toPlainObjectArray(arr: unknown, maxLen: number, keepFromStart = false): Record<string, unknown>[] {
  if (!Array.isArray(arr)) return [];
  const sliced = keepFromStart ? arr.slice(0, maxLen) : arr.slice(-maxLen);
  return sliced
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item) => JSON.parse(JSON.stringify(item)));
}

export function sanitizeProfileForCloud(raw: Partial<CloudProfilePayload>): CloudProfilePayload {
  const settingsRaw = (raw.settings ?? {}) as Partial<ProfileSettings>;
  const targetNum = Math.round(Number(settingsRaw.dailyFreqTarget ?? 350));
  const clampedFreq = Math.min(700, Math.max(20, Number.isFinite(targetNum) ? targetNum : 350));

  return {
    id: sanitizeShortId(String(raw.id || 'perfil_principal')),
    name: String(raw.name || 'Perfil Principal').trim().slice(0, 80) || 'Perfil Principal',
    bio: String(raw.bio || '').trim().slice(0, 280),
    focusArea: String(raw.focusArea || 'Claridad y hábitos diarios').trim().slice(0, 80),
    avatarColor: (ALLOWED_COLORS.has(String(raw.avatarColor))
      ? raw.avatarColor
      : 'indigo') as CloudProfilePayload['avatarColor'],
    avatarSymbol: String(raw.avatarSymbol || 'lotus').trim().slice(0, 32) || 'lotus',
    settings: {
      theme: settingsRaw.theme === 'light' ? 'light' : 'dark',
      soundEnabled: Boolean(settingsRaw.soundEnabled),
      quantumFieldIntensity: (ALLOWED_INTENSITY.has(String(settingsRaw.quantumFieldIntensity))
        ? settingsRaw.quantumFieldIntensity
        : 'normal') as ProfileSettings['quantumFieldIntensity'],
      autoLogHomeChat: settingsRaw.autoLogHomeChat !== false,
      dailyFreqTarget: clampedFreq,
    },
    buildHabits: toPlainObjectArray(raw.buildHabits, 60),
    quitHabits: toPlainObjectArray(raw.quitHabits, 40),
    vibrationalLog: toPlainObjectArray(raw.vibrationalLog, 150),
    homeChat: toPlainObjectArray(raw.homeChat, 24),
    labChat: toPlainObjectArray(raw.labChat, 20),
    chatHistory: toPlainObjectArray(raw.chatHistory, 25, true),
  };
}

export async function ensureUserAccount(user: User, activeProfileId: string): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const safeProfileId = sanitizeShortId(activeProfileId);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = String(user.displayName || user.email?.split('@')[0] || 'Explorador Quanto').slice(0, 80);
  const email = String(user.email || '').slice(0, 200);

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        activeProfileId: safeProfileId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    const data = snap.data();
    if (data?.activeProfileId !== safeProfileId || data?.displayName !== displayName) {
      try {
        await updateDoc(userRef, {
          displayName,
          activeProfileId: safeProfileId,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }
  }
}

export async function loadCloudAccountAndProfiles(user: User): Promise<{
  activeProfileId: string | null;
  profiles: CloudProfilePayload[];
}> {
  const userPath = `users/${user.uid}`;
  const profilesPath = `users/${user.uid}/profiles`;

  let activeProfileId: string | null = null;
  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      const data = userSnap.data();
      if (typeof data?.activeProfileId === 'string') {
        activeProfileId = data.activeProfileId;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  try {
    const q = query(collection(db, 'users', user.uid, 'profiles'), limit(20));
    const snap = await getDocs(q);
    const profiles = snap.docs.map((d) => sanitizeProfileForCloud({ id: d.id, ...d.data() }));
    return { activeProfileId, profiles };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, profilesPath);
  }
}

export async function saveCloudProfile(user: User, rawProfile: Partial<CloudProfilePayload>): Promise<CloudProfilePayload> {
  const clean = sanitizeProfileForCloud(rawProfile);
  await ensureUserAccount(user, clean.id);

  const docPath = `users/${user.uid}/profiles/${clean.id}`;
  const profileRef = doc(db, 'users', user.uid, 'profiles', clean.id);

  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(profileRef, {
        ...clean,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    try {
      await updateDoc(profileRef, {
        name: clean.name,
        bio: clean.bio,
        focusArea: clean.focusArea,
        avatarColor: clean.avatarColor,
        avatarSymbol: clean.avatarSymbol,
        settings: clean.settings,
        buildHabits: clean.buildHabits,
        quitHabits: clean.quitHabits,
        vibrationalLog: clean.vibrationalLog,
        homeChat: clean.homeChat,
        labChat: clean.labChat,
        chatHistory: clean.chatHistory,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  return clean;
}

export async function removeCloudProfile(user: User, profileId: string): Promise<void> {
  const safeId = sanitizeShortId(profileId);
  const docPath = `users/${user.uid}/profiles/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'profiles', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
