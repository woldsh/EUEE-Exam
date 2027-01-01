"use client";

export type SyncOperation =
  | {
      id: string;
      type: "practice-answer";
      createdAt: string;
      attemptId: string;
      questionId: string;
      selectedAnswer: "A" | "B" | "C" | "D";
    }
  | {
      id: string;
      type: "practice-complete";
      createdAt: string;
      attemptId: string;
    };

type PracticeSessionRecord = {
  subjectSlug: string;
  session: unknown;
  updatedAt: string;
};

const DB_NAME = "euee-exam-offline";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("practiceSessions")) {
        db.createObjectStore("practiceSessions", { keyPath: "subjectSlug" });
      }
      if (!db.objectStoreNames.contains("questions")) {
        db.createObjectStore("questions", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("syncQueue")) {
        db.createObjectStore("syncQueue", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("auth")) {
        db.createObjectStore("auth", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("examStates")) {
        db.createObjectStore("examStates", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(
  storeName: "practiceSessions" | "questions" | "syncQueue" | "auth" | "examStates",
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const request = operation(store);
    tx.oncomplete = () => {
      db.close();
      resolve(request && "result" in request ? request.result : undefined);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function cachePracticeSession(subjectSlug: string, session: unknown) {
  await transaction("practiceSessions", "readwrite", (store) =>
    store.put({ subjectSlug, session, updatedAt: new Date().toISOString() } satisfies PracticeSessionRecord),
  );
}

export async function readPracticeSession(subjectSlug: string): Promise<unknown | null> {
  const record = await transaction<PracticeSessionRecord>("practiceSessions", "readonly", (store) =>
    store.get(subjectSlug),
  );
  return record?.session ?? null;
}

export async function cacheQuestions(key: string, value: unknown) {
  await transaction("questions", "readwrite", (store) =>
    store.put({ key, value, updatedAt: new Date().toISOString() }),
  );
}

export async function readCachedQuestions<T>(key: string): Promise<T | null> {
  const record = await transaction<{ value: T }>("questions", "readonly", (store) => store.get(key));
  return record?.value ?? null;
}

export async function enqueueSync(operation: SyncOperation) {
  await transaction("syncQueue", "readwrite", (store) => store.put(operation));
}

export async function readSyncQueue(): Promise<SyncOperation[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("syncQueue", "readonly");
    const request = tx.objectStore("syncQueue").getAll();
    tx.oncomplete = () => {
      db.close();
      resolve((request.result as SyncOperation[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function removeSyncOperation(id: string) {
  await transaction("syncQueue", "readwrite", (store) => store.delete(id));
}

export async function cacheAuthUser(user: unknown) {
  await transaction("auth", "readwrite", (store) => store.put({ key: "current-user", user }));
}

export async function readCachedAuthUser<T>(): Promise<T | null> {
  const record = await transaction<{ user: T }>("auth", "readonly", (store) => store.get("current-user"));
  return record?.user ?? null;
}

export async function clearCachedAuthUser() {
  await transaction("auth", "readwrite", (store) => store.delete("current-user"));
}

export async function cacheExamState(key: string, state: unknown) {
  await transaction("examStates", "readwrite", (store) =>
    store.put({ key, state, updatedAt: new Date().toISOString() }),
  );
}

export async function readCachedExamState<T>(key: string): Promise<T | null> {
  const record = await transaction<{ state: T }>("examStates", "readonly", (store) => store.get(key));
  return record?.state ?? null;
}
