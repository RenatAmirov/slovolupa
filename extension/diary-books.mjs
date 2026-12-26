let connection;

function database() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('slovolupa-diary-books', 1);
    request.onupgradeneeded = () => {
      const files = request.result.createObjectStore('files');
      files.createIndex('expires', 'expires');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { connection = undefined; throw error; });
  return connection;
}

async function transact(action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', 'readwrite');
    let result;
    action(transaction.objectStore('files'), value => { result = value; });
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function stageDiaryBook(file) {
  const token = crypto.randomUUID();
  const now = Date.now();
  await transact(files => {
    const expired = files.index('expires').openKeyCursor(IDBKeyRange.upperBound(now));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (!cursor) return;
      files.delete(cursor.primaryKey);
      cursor.continue();
    };
    files.put({file, expires:now + 5 * 60_000}, token);
  });
  return token;
}

export function takeDiaryBook(token) {
  return transact((files, setResult) => {
    const request = files.get(token);
    request.onsuccess = () => {
      const entry = request.result;
      files.delete(token);
      if (entry?.expires > Date.now()) setResult(entry.file);
    };
  });
}
