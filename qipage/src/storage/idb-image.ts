const DB_NAME = 'qipage_db';
const DB_VERSION = 1;
const STORE_NAME = 'wallpapers';
const WALLPAPER_KEY = 'current_wallpaper';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * 校验并存储背景图片 Blob
 */
export async function saveBackgroundImage(blob: Blob): Promise<void> {
  // 校验图片大小 (10MB)
  const MAX_SIZE = 10 * 1024 * 1024;
  if (blob.size > MAX_SIZE) {
    throw new Error('图片大小超过 10MB 限制');
  }

  // 校验 MIME 类型
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(blob.type)) {
    throw new Error('仅支持 JPG、PNG 或 WebP 格式的图片');
  }

  // 解码校验，确保图片完整未损坏
  try {
    const bitmap = await createImageBitmap(blob);
    bitmap.close();
  } catch {
    throw new Error('图片解析失败，文件可能已损坏');
  }

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const putRequest = store.put(blob, WALLPAPER_KEY);
    putRequest.onsuccess = () => resolve();
    putRequest.onerror = () => reject(putRequest.error);
  });
}

/**
 * 读取当前背景图片 Blob
 */
export async function getBackgroundImage(): Promise<Blob | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getRequest = store.get(WALLPAPER_KEY);
      getRequest.onsuccess = () => resolve(getRequest.result || null);
      getRequest.onerror = () => reject(getRequest.error);
    });
  } catch (err) {
    console.warn('[qipage] 读取背景图失败:', err);
    return null;
  }
}

/**
 * 删除当前背景图片
 */
export async function removeBackgroundImage(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const delRequest = store.delete(WALLPAPER_KEY);
      delRequest.onsuccess = () => resolve();
      delRequest.onerror = () => reject(delRequest.error);
    });
  } catch (err) {
    console.warn('[qipage] 删除背景图失败:', err);
  }
}
