import type { Feature } from './features.ts';
import type { Location } from './geo.ts';

export interface TreeRecord {
  id: string;
  createdAt: string;
  species: string;
  /** The R3 result lines as shown when the record was saved. */
  resultLines: string[];
  /** Captured feature photos as data URLs. */
  photos: { feature: Feature; dataUrl: string }[];
  /** Additional pictures (R8), as data URLs. */
  extraPhotos: string[];
  notes: string;
  location: Location | null;
  locationNote: string | null;
}

export interface RecordStore {
  add(record: TreeRecord): Promise<void>;
  list(): Promise<TreeRecord[]>;
  get(id: string): Promise<TreeRecord | undefined>;
  update(record: TreeRecord): Promise<void>;
}

const DB_NAME = 'tree-id';
const DB_VERSION = 1;
const STORE = 'records';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Records are kept on the device only (A2). */
export function createIndexedDbStore(factory: IDBFactory = indexedDB): RecordStore {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= openDb(factory));
  const tx = async (mode: IDBTransactionMode) => (await db()).transaction(STORE, mode).objectStore(STORE);
  return {
    async add(record) {
      await req((await tx('readwrite')).add(record));
    },
    async update(record) {
      await req((await tx('readwrite')).put(record));
    },
    async get(id) {
      return (await req((await tx('readonly')).get(id))) as TreeRecord | undefined;
    },
    async list() {
      const all = (await req((await tx('readonly')).index('createdAt').getAll())) as TreeRecord[];
      return all.reverse();
    },
  };
}

export function newRecordId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
