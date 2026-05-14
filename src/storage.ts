const STORAGE_TIMEOUT_MS = 800;

async function loadStorageApi() {
  try {
    const framework = await import('@apps-in-toss/web-framework');
    return framework.Storage;
  } catch {
    return null;
  }
}

export async function getPersistedValue(key: string) {
  const storage = await loadStorageApi();

  if (storage?.getItem != null) {
    const value = await withTimeout(storage.getItem(key), STORAGE_TIMEOUT_MS).catch(() => null);
    if (value != null) {
      return value;
    }
  }

  return localStorage.getItem(key);
}

export async function setPersistedValue(key: string, value: string) {
  const storage = await loadStorageApi();

  if (storage?.setItem != null) {
    const saved = await withTimeout(storage.setItem(key, value), STORAGE_TIMEOUT_MS).then(
      () => true,
      () => false,
    );

    if (saved) {
      return;
    }
  }

  localStorage.setItem(key, value);
}

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('STORAGE_TIMEOUT')), ms);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}
