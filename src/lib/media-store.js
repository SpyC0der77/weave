 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }/**
 * Persistent browser media store: OPFS for bytes, IndexedDB for the catalog.
 * Composition clips keep logical paths like "media/foo.mp4".
 */

const DB_NAME = "weave-media"
const DB_VERSION = 1
const META_STORE = "meta"
const OPFS_ROOT = "weave-media"
const OPFS_FILES = "files"
const OPFS_THUMBS = "thumbs"

 


















const objectUrlCache = new Map()

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onerror = () => reject(_nullishCoalesce(req.error, () => ( new Error("IndexedDB open failed"))))
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "path" })
      }
    }
    req.onsuccess = () => resolve(req.result)
  })
}

function idbRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(_nullishCoalesce(req.error, () => ( new Error("IndexedDB request failed"))))
  })
}

async function opfsDir(
  ...segments
) {
  let dir = await navigator.storage.getDirectory()
  for (const segment of [OPFS_ROOT, ...segments]) {
    dir = await dir.getDirectoryHandle(segment, { create: true })
  }
  return dir
}

async function writeOpfsFile(
  subdir,
  fileName,
  data
) {
  const dir = await opfsDir(subdir)
  const handle = await dir.getFileHandle(fileName, { create: true })
  const writable = await handle.createWritable()
  try {
    const chunk =
      data instanceof Blob
        ? data
        : data instanceof ArrayBuffer
          ? data
          : data.buffer.slice(
              data.byteOffset,
              data.byteOffset + data.byteLength
            )
    await writable.write(chunk )
  } finally {
    await writable.close()
  }
}

async function readOpfsFile(
  subdir,
  fileName
) {
  try {
    const dir = await opfsDir(subdir)
    const handle = await dir.getFileHandle(fileName)
    return await handle.getFile()
  } catch (e) {
    return null
  }
}

async function removeOpfsFile(subdir, fileName) {
  try {
    const dir = await opfsDir(subdir)
    await dir.removeEntry(fileName)
  } catch (e2) {
    // already gone
  }
}

/** Safe basename for OPFS keys (paths use media/<name>). */
export function mediaFileName(path) {
  return _nullishCoalesce(path.replace(/\\/g, "/").split("/").pop(), () => ( path))
}

function thumbKey(path, kind) {
  const base = mediaFileName(path)
  if (kind === "thumb") return `${base}__thumb.webp`
  if (kind === "sprite") return `${base}__sprite.webp`
  return `${base}__sprite.vtt`
}

export async function listStoredMedia() {
  const db = await openDb()
  try {
    const tx = db.transaction(META_STORE, "readonly")
    const store = tx.objectStore(META_STORE)
    const rows = await idbRequest(store.getAll() )
    return (_nullishCoalesce(rows, () => ( []))).sort((a, b) => a.name.localeCompare(b.name))
  } finally {
    db.close()
  }
}

export async function getStoredMediaMeta(
  path
) {
  const db = await openDb()
  try {
    const tx = db.transaction(META_STORE, "readonly")
    const row = await idbRequest(
      tx.objectStore(META_STORE).get(path) 
    )
    return row
  } finally {
    db.close()
  }
}

export async function putStoredMediaMeta(meta) {
  const db = await openDb()
  try {
    const tx = db.transaction(META_STORE, "readwrite")
    await idbRequest(tx.objectStore(META_STORE).put(meta))
  } finally {
    db.close()
  }
}

export async function writeMediaBlob(
  path,
  data
) {
  await writeOpfsFile(OPFS_FILES, mediaFileName(path), data)
  revokeObjectUrl(path)
}

export async function readMediaBlob(path) {
  return readOpfsFile(OPFS_FILES, mediaFileName(path))
}

export async function writeThumbBlob(
  path,
  blob
) {
  await writeOpfsFile(OPFS_THUMBS, thumbKey(path, "thumb"), blob)
}

export async function writeSpriteAssets(
  path,
  sprite,
  vtt
) {
  await writeOpfsFile(OPFS_THUMBS, thumbKey(path, "sprite"), sprite)
  await writeOpfsFile(
    OPFS_THUMBS,
    thumbKey(path, "vtt"),
    new Blob([vtt], { type: "text/vtt" })
  )
}

export async function readThumbBlob(path) {
  return readOpfsFile(OPFS_THUMBS, thumbKey(path, "thumb"))
}

export async function readSpriteBlob(path) {
  return readOpfsFile(OPFS_THUMBS, thumbKey(path, "sprite"))
}

export async function readSpriteVtt(path) {
  const file = await readOpfsFile(OPFS_THUMBS, thumbKey(path, "vtt"))
  if (!file) return null
  return file.text()
}

function revokeObjectUrl(path) {
  const url = objectUrlCache.get(path)
  if (url) {
    URL.revokeObjectURL(url)
    objectUrlCache.delete(path)
  }
}

/** Stable object URL for a stored media file (cached until revoked/replaced). */
export async function getMediaObjectUrl(path) {
  const cached = objectUrlCache.get(path)
  if (cached) return cached
  const file = await readMediaBlob(path)
  if (!file) return null
  const url = URL.createObjectURL(file)
  objectUrlCache.set(path, url)
  return url
}

export async function getThumbObjectUrl(path) {
  const key = `thumb:${path}`
  const cached = objectUrlCache.get(key)
  if (cached) return cached
  const file = await readThumbBlob(path)
  if (!file) return null
  const url = URL.createObjectURL(file)
  objectUrlCache.set(key, url)
  return url
}

export async function getSpriteObjectUrl(path) {
  const key = `sprite:${path}`
  const cached = objectUrlCache.get(key)
  if (cached) return cached
  const file = await readSpriteBlob(path)
  if (!file) return null
  const url = URL.createObjectURL(file)
  objectUrlCache.set(key, url)
  return url
}

export async function deleteStoredMedia(path) {
  revokeObjectUrl(path)
  revokeObjectUrl(`thumb:${path}`)
  revokeObjectUrl(`sprite:${path}`)
  await removeOpfsFile(OPFS_FILES, mediaFileName(path))
  await removeOpfsFile(OPFS_THUMBS, thumbKey(path, "thumb"))
  await removeOpfsFile(OPFS_THUMBS, thumbKey(path, "sprite"))
  await removeOpfsFile(OPFS_THUMBS, thumbKey(path, "vtt"))
  const db = await openDb()
  try {
    const tx = db.transaction(META_STORE, "readwrite")
    await idbRequest(tx.objectStore(META_STORE).delete(path))
  } finally {
    db.close()
  }
}

/** Wipe the entire media catalog and OPFS bytes (object URLs revoked). */
export async function clearAllStoredMedia() {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url)
  }
  objectUrlCache.clear()

  const db = await openDb()
  try {
    const tx = db.transaction(META_STORE, "readwrite")
    await idbRequest(tx.objectStore(META_STORE).clear())
  } finally {
    db.close()
  }

  try {
    const root = await navigator.storage.getDirectory()
    await root.removeEntry(OPFS_ROOT, { recursive: true })
  } catch (e3) {
    // Root may not exist yet.
  }
}

/** Unique media/<name> path given existing catalog names. */
export async function allocateMediaPath(fileName) {
  const existing = new Set((await listStoredMedia()).map((m) => m.path))
  // Also avoid colliding with in-flight names by checking OPFS loosely via catalog.
  const ext = fileName.includes(".")
    ? fileName.slice(fileName.lastIndexOf("."))
    : ""
  const stem = ext ? fileName.slice(0, -ext.length) : fileName
  let candidate = `media/${fileName}`
  let n = 1
  while (existing.has(candidate)) {
    candidate = `media/${stem}-${n}${ext}`
    n += 1
  }
  return candidate
}

export function isMediaStoreSupported() {
  return (
    typeof indexedDB !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!_optionalChain([navigator, 'access', _ => _.storage, 'optionalAccess', _2 => _2.getDirectory])
  )
}
