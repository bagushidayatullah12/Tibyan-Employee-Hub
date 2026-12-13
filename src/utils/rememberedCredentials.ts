// src/utils/rememberedCredentials.ts
// Encrypted local persistence for remembered login username/email & password across all user roles.

import type { Locale } from '../types/common';
import type { RoleCode } from '../types/auth';

export const REMEMBERED_CREDENTIALS_STORAGE_KEY = 'tibyan_remembered_credentials_v1';
const VAULT_DEVICE_SEED_STORAGE_KEY = 'tibyan_credential_vault_seed_v1';
const KEYSTORE_DB_NAME = 'tibyan_credential_keystore_v1';
const KEYSTORE_STORE_NAME = 'keys';
const KEYSTORE_MASTER_KEY_ID = 'vault_master_key';
const MAX_REMEMBERED_CREDENTIALS = 12;

type SecretAlgorithm = 'AES-GCM-IDB-v1' | 'AES-GCM-DEV-v1' | 'OBF-v1';

interface EncryptedSecretEnvelope {
  alg: SecretAlgorithm;
  iv: string;
  ct: string;
}

interface StoredCredentialRecord {
  version: 1;
  id: string;
  identifier: string;
  resolvedEmail?: string;
  displayName?: string;
  roleCode?: RoleCode;
  roleCodes?: RoleCode[];
  roleName?: string;
  branchName?: string;
  savedAt: string;
  lastUsedAt: string;
  secret: EncryptedSecretEnvelope;
}

/**
 * Decrypted in-memory representation of a remembered login account for LoginPage auto-fill.
 */
export interface RememberedCredential {
  id: string;
  identifier: string;
  resolvedEmail?: string;
  password: string;
  displayName?: string;
  roleCode?: RoleCode;
  roleCodes?: RoleCode[];
  roleName?: string;
  branchName?: string;
  savedAt: string;
  lastUsedAt: string;
}

/**
 * Input payload accepted when persisting a verified login credential on user request.
 */
export interface SaveRememberedCredentialInput {
  identifier: string;
  resolvedEmail?: string | null;
  password: string;
  displayName?: string | null;
  roleCode?: RoleCode | null;
  roleCodes?: RoleCode[];
  roleName?: string | null;
  branchName?: string | null;
}

const ROLE_LABELS_BY_CODE: Record<RoleCode, { id: string; ar: string }> = {
  super_admin: { id: 'Super Admin', ar: 'مدير النظام' },
  pembina_yayasan: { id: 'Pembina Yayasan', ar: 'مشرف المؤسسة' },
  admin_hr: { id: 'Admin HR', ar: 'إدارة الموارد البشرية' },
  admin_payroll: { id: 'Admin Payroll', ar: 'إدارة الرواتب' },
  pimpinan_pesantren: { id: 'Pimpinan Pesantren', ar: 'قائد المعهد' },
  kepala_divisi: { id: 'Kepala Divisi', ar: 'رئيس القسم' },
  kepala_unit: { id: 'Kepala Unit', ar: 'رئيس الوحدة' },
  recruiter: { id: 'Admin Rekrutmen', ar: 'مسؤول التوظيف' },
  pegawai: { id: 'Pegawai', ar: 'موظف' },
};

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function isBrowserStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function getWebCrypto(): Crypto | null {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto) {
      return globalThis.crypto;
    }
  } catch {
    // Ignore global crypto access error
  }
  return null;
}

function hasSubtleCrypto(): boolean {
  const cryptoObj = getWebCrypto();
  return Boolean(
    cryptoObj &&
      typeof cryptoObj.subtle !== 'undefined' &&
      typeof cryptoObj.subtle.encrypt === 'function' &&
      typeof cryptoObj.subtle.decrypt === 'function'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  const cryptoObj = getWebCrypto();
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

function getOrCreateDeviceSeedBytes(): Uint8Array {
  if (!isBrowserStorageAvailable()) {
    return randomBytes(32);
  }
  try {
    const existing = window.localStorage.getItem(VAULT_DEVICE_SEED_STORAGE_KEY);
    if (existing) {
      const decoded = base64ToBytes(existing);
      if (decoded.length === 32) {
        return decoded;
      }
    }
  } catch {
    // Ignore corrupt seed and regenerate
  }

  const fresh = randomBytes(32);
  try {
    window.localStorage.setItem(VAULT_DEVICE_SEED_STORAGE_KEY, bytesToBase64(fresh));
  } catch {
    // Ignore storage quota error
  }
  return fresh;
}

function getExistingDeviceSeedBytes(): Uint8Array | null {
  if (!isBrowserStorageAvailable()) return null;
  try {
    const existing = window.localStorage.getItem(VAULT_DEVICE_SEED_STORAGE_KEY);
    if (!existing) return null;
    const decoded = base64ToBytes(existing);
    return decoded.length === 32 ? decoded : null;
  } catch {
    return null;
  }
}

async function getIndexedDbVaultKey(createIfMissing: boolean): Promise<CryptoKey | null> {
  if (!hasSubtleCrypto()) return null;
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return null;
  }

  const cryptoObj = getWebCrypto();
  if (!cryptoObj?.subtle) return null;

  return new Promise<CryptoKey | null>((resolve) => {
    let settled = false;
    const finish = (val: CryptoKey | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const guardTimer = setTimeout(() => finish(null), 500);

    try {
      const openReq = window.indexedDB.open(KEYSTORE_DB_NAME, 1);

      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains(KEYSTORE_STORE_NAME)) {
          db.createObjectStore(KEYSTORE_STORE_NAME);
        }
      };

      openReq.onerror = () => {
        clearTimeout(guardTimer);
        finish(null);
      };

      openReq.onblocked = () => {
        clearTimeout(guardTimer);
        finish(null);
      };

      openReq.onsuccess = () => {
        const db = openReq.result;
        try {
          const readTx = db.transaction(KEYSTORE_STORE_NAME, 'readonly');
          const store = readTx.objectStore(KEYSTORE_STORE_NAME);
          const getReq = store.get(KEYSTORE_MASTER_KEY_ID);

          getReq.onerror = () => {
            clearTimeout(guardTimer);
            db.close();
            finish(null);
          };

          getReq.onsuccess = async () => {
            const existingKey = getReq.result as CryptoKey | undefined;
            if (existingKey) {
              clearTimeout(guardTimer);
              db.close();
              finish(existingKey);
              return;
            }

            if (!createIfMissing) {
              clearTimeout(guardTimer);
              db.close();
              finish(null);
              return;
            }

            try {
              const generated = await cryptoObj.subtle.generateKey(
                { name: 'AES-GCM', length: 256 },
                false,
                ['encrypt', 'decrypt']
              );
              const writeTx = db.transaction(KEYSTORE_STORE_NAME, 'readwrite');
              const writeStore = writeTx.objectStore(KEYSTORE_STORE_NAME);
              writeStore.put(generated, KEYSTORE_MASTER_KEY_ID);
              writeTx.oncomplete = () => {
                clearTimeout(guardTimer);
                db.close();
                finish(generated);
              };
              writeTx.onerror = () => {
                clearTimeout(guardTimer);
                db.close();
                finish(null);
              };
            } catch {
              clearTimeout(guardTimer);
              db.close();
              finish(null);
            }
          };
        } catch {
          clearTimeout(guardTimer);
          db.close();
          finish(null);
        }
      };
    } catch {
      clearTimeout(guardTimer);
      finish(null);
    }
  });
}

async function importDeviceAesKey(seedBytes: Uint8Array): Promise<CryptoKey | null> {
  const cryptoObj = getWebCrypto();
  if (!cryptoObj?.subtle) return null;
  try {
    return await cryptoObj.subtle.importKey(
      'raw',
      toArrayBuffer(seedBytes),
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

function xorStreamTransform(payload: Uint8Array, seed: Uint8Array, iv: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length);
  let state = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    state ^= seed[i];
    state = Math.imul(state, 0x01000193) >>> 0;
  }
  for (let i = 0; i < iv.length; i += 1) {
    state ^= iv[i];
    state = Math.imul(state, 0x01000193) >>> 0;
  }

  for (let i = 0; i < payload.length; i += 1) {
    state ^= (state << 13) >>> 0;
    state ^= state >>> 17;
    state ^= (state << 5) >>> 0;
    const mask = (state ^ seed[i % seed.length] ^ iv[i % iv.length]) & 0xff;
    out[i] = payload[i] ^ mask;
  }
  return out;
}

const MAX_CREDENTIAL_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14-day idle retention cap

function isProductionStrictVaultMode(): boolean {
  const isTest =
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test');
  const isDev = typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV);
  return !isDev && !isTest;
}

async function encryptPassword(plaintext: string): Promise<EncryptedSecretEnvelope | null> {
  const plainBytes = TEXT_ENCODER.encode(plaintext);
  const cryptoObj = getWebCrypto();
  const strictProd = isProductionStrictVaultMode();

  if (hasSubtleCrypto() && cryptoObj?.subtle) {
    const iv = randomBytes(12);
    const idbKey = await getIndexedDbVaultKey(true);
    if (idbKey) {
      try {
        const cipherBuffer = await cryptoObj.subtle.encrypt(
          { name: 'AES-GCM', iv: toArrayBuffer(iv) },
          idbKey,
          toArrayBuffer(plainBytes)
        );
        return {
          alg: 'AES-GCM-IDB-v1',
          iv: bytesToBase64(iv),
          ct: bytesToBase64(new Uint8Array(cipherBuffer)),
        };
      } catch {
        if (strictProd) return null;
      }
    }

    if (strictProd) {
      // Production strictly requires non-extractable IndexedDB WebCrypto AES-GCM key
      return null;
    }

    const seed = getOrCreateDeviceSeedBytes();
    const devKey = await importDeviceAesKey(seed);
    if (devKey) {
      const cipherBuffer = await cryptoObj.subtle.encrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(iv) },
        devKey,
        toArrayBuffer(plainBytes)
      );
      return {
        alg: 'AES-GCM-DEV-v1',
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(cipherBuffer)),
      };
    }
  }

  if (strictProd) {
    return null;
  }

  const iv = randomBytes(16);
  const seed = getOrCreateDeviceSeedBytes();
  const masked = xorStreamTransform(plainBytes, seed, iv);
  return {
    alg: 'OBF-v1',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(masked),
  };
}

async function decryptPassword(envelope: EncryptedSecretEnvelope): Promise<string | null> {
  if (!envelope || !envelope.ct || !envelope.iv) return null;
  const strictProd = isProductionStrictVaultMode();

  try {
    const ivBytes = base64ToBytes(envelope.iv);
    const cipherBytes = base64ToBytes(envelope.ct);
    const cryptoObj = getWebCrypto();

    if (envelope.alg === 'AES-GCM-IDB-v1' && hasSubtleCrypto() && cryptoObj?.subtle) {
      const idbKey = await getIndexedDbVaultKey(false);
      if (!idbKey) return null;
      const plainBuffer = await cryptoObj.subtle.decrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
        idbKey,
        toArrayBuffer(cipherBytes)
      );
      return TEXT_DECODER.decode(plainBuffer);
    }

    // Production strictly rejects weak same-storage AES-GCM-DEV-v1 and XOR OBF-v1 envelopes
    if (strictProd) {
      return null;
    }

    if (envelope.alg === 'AES-GCM-DEV-v1' && hasSubtleCrypto() && cryptoObj?.subtle) {
      const seed = getExistingDeviceSeedBytes();
      if (!seed) return null;
      const devKey = await importDeviceAesKey(seed);
      if (!devKey) return null;
      const plainBuffer = await cryptoObj.subtle.decrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
        devKey,
        toArrayBuffer(cipherBytes)
      );
      return TEXT_DECODER.decode(plainBuffer);
    }

    if (envelope.alg === 'OBF-v1') {
      const seed = getExistingDeviceSeedBytes();
      if (!seed) return null;
      const plainBytes = xorStreamTransform(cipherBytes, seed, ivBytes);
      return TEXT_DECODER.decode(plainBytes);
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeIdentifierKey(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

function readStoredRecords(): StoredCredentialRecord[] {
  if (!isBrowserStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(REMEMBERED_CREDENTIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredCredentialRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StoredCredentialRecord).identifier === 'string' &&
        typeof (item as StoredCredentialRecord).secret === 'object'
    );
  } catch {
    return [];
  }
}

function writeStoredRecords(records: StoredCredentialRecord[]): void {
  if (!isBrowserStorageAvailable()) return;
  try {
    if (records.length === 0) {
      window.localStorage.removeItem(REMEMBERED_CREDENTIALS_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(REMEMBERED_CREDENTIALS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function sortByLastUsedDesc<T extends { lastUsedAt: string }>(entries: T[]): T[] {
  return [...entries].sort(
    (a, b) => new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime()
  );
}

function dedupeRoleCodes(roleCodes?: RoleCode[], primaryRole?: RoleCode | null): RoleCode[] | undefined {
  const combined: RoleCode[] = [];
  if (primaryRole) combined.push(primaryRole);
  if (Array.isArray(roleCodes)) {
    for (const rc of roleCodes) {
      if (rc && !combined.includes(rc)) {
        combined.push(rc);
      }
    }
  }
  return combined.length > 0 ? combined : undefined;
}

/**
 * Formats localized role badges (supporting single-role and multi-role accounts across all 9 roles).
 */
export function formatRememberedRoleLabel(
  entry: Pick<RememberedCredential, 'roleCode' | 'roleCodes' | 'roleName'>,
  locale: Locale = 'id'
): string {
  const codes = dedupeRoleCodes(entry.roleCodes, entry.roleCode);
  if (codes && codes.length > 0) {
    return codes
      .map((code) => ROLE_LABELS_BY_CODE[code]?.[locale] || ROLE_LABELS_BY_CODE[code]?.id || code)
      .join(' • ');
  }
  return entry.roleName?.trim() || (locale === 'ar' ? 'حساب مستخدم' : 'Akun Pengguna');
}

/**
 * Loads and decrypts all remembered user credentials ordered from most recently used.
 * Automatically ignores records whose secret cannot be decrypted (e.g. cleared device keystore).
 */
export async function listRememberedCredentials(): Promise<RememberedCredential[]> {
  const rawRecords = readStoredRecords();
  if (rawRecords.length === 0) return [];

  const sorted = sortByLastUsedDesc(rawRecords);
  const decryptedList: RememberedCredential[] = [];
  const validRecordsToKeep: StoredCredentialRecord[] = [];
  const nowMs = Date.now();
  const enforceTtl = isProductionStrictVaultMode();
  let droppedUnreadable = false;

  for (const record of sorted) {
    if (enforceTtl) {
      const lastUsedMs = Date.parse(record.lastUsedAt || record.savedAt || '');
      if (Number.isFinite(lastUsedMs) && nowMs - lastUsedMs > MAX_CREDENTIAL_TTL_MS) {
        droppedUnreadable = true;
        continue;
      }
    }
    const plainPassword = await decryptPassword(record.secret);
    if (plainPassword === null) {
      droppedUnreadable = true;
      continue;
    }
    validRecordsToKeep.push(record);
    decryptedList.push({
      id: record.id,
      identifier: record.identifier,
      resolvedEmail: record.resolvedEmail,
      password: plainPassword,
      displayName: record.displayName,
      roleCode: record.roleCode,
      roleCodes: record.roleCodes,
      roleName: record.roleName,
      branchName: record.branchName,
      savedAt: record.savedAt,
      lastUsedAt: record.lastUsedAt,
    });
  }

  if (droppedUnreadable) {
    writeStoredRecords(validRecordsToKeep);
  }

  return decryptedList;
}

/**
 * Encrypts and stores (or updates) a user's remembered username/email and password for any role.
 */
export async function saveRememberedCredential(
  input: SaveRememberedCredentialInput
): Promise<RememberedCredential[]> {
  const identifier = input.identifier.trim();
  const password = input.password;
  if (!identifier || !password) {
    return listRememberedCredentials();
  }

  const normalizedId = normalizeIdentifierKey(identifier);
  const normalizedResolvedEmail = normalizeIdentifierKey(input.resolvedEmail);
  const nowIso = new Date().toISOString();
  const encryptedSecret = await encryptPassword(password);
  if (!encryptedSecret) {
    // In production strict mode, refuse to persist weak/unencrypted credentials
    return listRememberedCredentials();
  }

  const existingRecords = readStoredRecords();
  const matchedExisting = existingRecords.find((item) => {
    const itemId = normalizeIdentifierKey(item.id);
    const itemIdent = normalizeIdentifierKey(item.identifier);
    const itemResolved = normalizeIdentifierKey(item.resolvedEmail);
    return (
      itemId === normalizedId ||
      itemIdent === normalizedId ||
      (normalizedResolvedEmail !== '' &&
        (itemResolved === normalizedResolvedEmail || itemIdent === normalizedResolvedEmail))
    );
  });

  const cleanRoleCodes = dedupeRoleCodes(input.roleCodes, input.roleCode);
  const nextRecord: StoredCredentialRecord = {
    version: 1,
    id: normalizedId,
    identifier,
    resolvedEmail: input.resolvedEmail?.trim() || undefined,
    displayName: input.displayName?.trim() || undefined,
    roleCode: input.roleCode || cleanRoleCodes?.[0],
    roleCodes: cleanRoleCodes,
    roleName: input.roleName?.trim() || undefined,
    branchName: input.branchName?.trim() || undefined,
    savedAt: matchedExisting?.savedAt || nowIso,
    lastUsedAt: nowIso,
    secret: encryptedSecret,
  };

  const remaining = existingRecords.filter((item) => item !== matchedExisting);
  const merged = sortByLastUsedDesc([nextRecord, ...remaining]).slice(0, MAX_REMEMBERED_CREDENTIALS);
  writeStoredRecords(merged);

  return listRememberedCredentials();
}

/**
 * Removes a single remembered credential entry matching the given id, username, or resolved email.
 */
export async function removeRememberedCredential(
  idOrIdentifier: string
): Promise<RememberedCredential[]> {
  const targetKey = normalizeIdentifierKey(idOrIdentifier);
  if (!targetKey) {
    return listRememberedCredentials();
  }

  const existingRecords = readStoredRecords();
  const filtered = existingRecords.filter((item) => {
    const itemId = normalizeIdentifierKey(item.id);
    const itemIdent = normalizeIdentifierKey(item.identifier);
    const itemResolved = normalizeIdentifierKey(item.resolvedEmail);
    return itemId !== targetKey && itemIdent !== targetKey && itemResolved !== targetKey;
  });

  writeStoredRecords(filtered);
  return listRememberedCredentials();
}

/**
 * Clears all remembered credentials from local storage on this device.
 */
export async function clearAllRememberedCredentials(): Promise<void> {
  if (!isBrowserStorageAvailable()) return;
  try {
    window.localStorage.removeItem(REMEMBERED_CREDENTIALS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
