export interface VideoBookmark {
  readonly time: number
  readonly label?: string
}

const STORAGE_KEY = '115Master_video_bookmarks'
const MAX_MEDIA_ENTRIES = 200
const BOOKMARK_MATCH_TOLERANCE_SECONDS = 3

type BookmarkStore = Record<string, VideoBookmark[]>

function getStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined
  }
  catch {
    return undefined
  }
}

function readStore(): BookmarkStore {
  const storage = getStorage()
  if (!storage)
    return {}
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw)
      return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {}
    const result: BookmarkStore = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value))
        continue
      const valid = value
        .filter((item): item is VideoBookmark =>
          Boolean(item)
          && typeof item === 'object'
          && typeof (item as VideoBookmark).time === 'number'
          && Number.isFinite((item as VideoBookmark).time)
          && (item as VideoBookmark).time >= 0,
        )
        .map(item => ({
          time: Math.round(item.time),
          ...(typeof item.label === 'string' && item.label.trim() ? { label: item.label.trim() } : {}),
        }))
        .sort((a, b) => a.time - b.time)
      if (valid.length)
        result[key] = valid
    }
    return result
  }
  catch {
    return {}
  }
}

function writeStore(store: BookmarkStore) {
  const storage = getStorage()
  if (!storage)
    return
  const entries = Object.entries(store).slice(-MAX_MEDIA_ENTRIES)
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  }
  catch {
    // ignore quota errors
  }
}

export function getVideoBookmarks(pickCode: string): VideoBookmark[] {
  if (!pickCode)
    return []
  return readStore()[pickCode] ?? []
}

export function hasBookmarkNear(bookmarks: readonly VideoBookmark[], seconds: number): boolean {
  if (!Number.isFinite(seconds) || seconds < 0)
    return false
  return bookmarks.some(item => Math.abs(item.time - seconds) <= BOOKMARK_MATCH_TOLERANCE_SECONDS)
}

export function toggleVideoBookmark(pickCode: string, seconds: number): {
  bookmarks: VideoBookmark[]
  added: boolean
  time: number
} {
  const targetTime = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0))
  if (!pickCode)
    return { bookmarks: [], added: false, time: targetTime }

  const store = readStore()
  const current = store[pickCode] ?? []
  const existingIndex = current.findIndex(item => Math.abs(item.time - targetTime) <= BOOKMARK_MATCH_TOLERANCE_SECONDS)
  let next: VideoBookmark[]
  let added: boolean
  let affectedTime: number

  if (existingIndex >= 0) {
    affectedTime = current[existingIndex].time
    next = current.filter((_, index) => index !== existingIndex)
    added = false
  }
  else {
    affectedTime = targetTime
    next = [...current, { time: targetTime }].sort((a, b) => a.time - b.time)
    added = true
  }

  delete store[pickCode]
  if (next.length)
    store[pickCode] = next
  writeStore(store)
  return { bookmarks: next, added, time: affectedTime }
}

/** 更新指定时间点书签的备注标签 */
export function updateVideoBookmarkLabel(
  pickCode: string,
  time: number,
  label: string,
): VideoBookmark[] {
  if (!pickCode || !Number.isFinite(time))
    return []
  const store = readStore()
  const current = store[pickCode] ?? []
  const targetTime = Math.max(0, Math.round(time))
  const trimmed = label.trim()
  let changed = false
  const next = current.map((item) => {
    if (item.time !== targetTime)
      return item
    changed = true
    return trimmed
      ? { time: item.time, label: trimmed }
      : { time: item.time }
  })
  if (!changed)
    return current
  store[pickCode] = next
  writeStore(store)
  return next
}

/** 删除指定时间点的书签 */
export function removeVideoBookmark(pickCode: string, time: number): VideoBookmark[] {
  if (!pickCode || !Number.isFinite(time))
    return []
  const store = readStore()
  const current = store[pickCode] ?? []
  const targetTime = Math.max(0, Math.round(time))
  const next = current.filter(item => item.time !== targetTime)
  if (next.length === current.length)
    return current
  delete store[pickCode]
  if (next.length)
    store[pickCode] = next
  writeStore(store)
  return next
}

/** 清空指定视频的全部书签 */
export function clearVideoBookmarks(pickCode: string): VideoBookmark[] {
  if (!pickCode)
    return []
  const store = readStore()
  if (!(pickCode in store))
    return []
  delete store[pickCode]
  writeStore(store)
  return []
}

/** 查找当前播放时间之前或之后的相邻书签 */
export function findAdjacentBookmark(
  bookmarks: readonly VideoBookmark[],
  seconds: number,
  direction: -1 | 1,
): VideoBookmark | undefined {
  if (!bookmarks.length || !Number.isFinite(seconds))
    return undefined
  if (direction === 1) {
    const threshold = Math.floor(seconds) + 1
    return bookmarks.find(item => item.time > threshold)
  }
  const threshold = Math.ceil(seconds) - 1
  for (let index = bookmarks.length - 1; index >= 0; index--) {
    if (bookmarks[index].time < threshold)
      return bookmarks[index]
  }
  return undefined
}
