import type { Share } from '@115master/drive115'
import type { Subtitle } from '@115master/player-features'
import type { ProcessedSubtitle } from '@115master/subtitle-source'
import { FetchRequest } from '@115master/shared'
import { subtitleSource } from '@115master/subtitle-source'
import { shallowRef } from 'vue'
import { subtitleCache } from '@/utils/cache/subtitleCache'
import { subtitlePreference } from '@/utils/cache/subtitlePreference'
import { drive115 } from '@/utils/drive115Instance'
import { getFilesItemId, getSubtitleFileFormat } from '@/utils/filesItem'
import { GMRequestInstance } from '@/utils/request/gmRequest'
import { parseResourceUrl } from '@/utils/resourceUrl'
import { rankSubtitles } from './rankSubtitles'

const fetchRequest = new FetchRequest()

const subtitlecat = new subtitleSource.SubtitleCat({
  request: GMRequestInstance,
})

const thunder = new subtitleSource.Thunder({
  request: GMRequestInstance,
})

const sourceNames = ['Subtitle Cat', '迅雷', '115'] as const
type SourceName = typeof sourceNames[number]

interface SourceResult {
  subtitles: Subtitle[]
  failed: boolean
}

interface SubtitleQuery {
  pickcode: string
  filename: string
  keyword: string
  cid: string
}

const MAX_FOLDER_SUBTITLES = 8
const FOLDER_FILES_CACHE_TTL_MS = 30_000

function normalizeFileStem(name: string): string {
  return name.replace(/\.[^.]+$/, '').toLowerCase()
}

function shareStemPrefix(videoFilename: string, subtitleFilename: string): number {
  const videoStem = normalizeFileStem(videoFilename)
  const subStem = normalizeFileStem(subtitleFilename)
  if (!videoStem || !subStem)
    return 0
  if (subStem === videoStem)
    return 3
  if (subStem.startsWith(videoStem) || videoStem.startsWith(subStem))
    return 2
  return 1
}

async function collectSubtitles(requests: (Subtitle | Promise<Subtitle>)[]): Promise<SourceResult> {
  const results = await Promise.allSettled(requests)
  return {
    subtitles: results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
    failed: results.some(result => result.status === 'rejected'),
  }
}

function subtitleLabel(title: string, format: string) {
  const extension = `.${format.toLowerCase()}`
  return format && title.toLowerCase().endsWith(extension) ? title.slice(0, -extension.length) : title
}

function resolveNetworkDownloadUrl(value: string | undefined): string | undefined {
  if (!value)
    return undefined
  const trimmed = value.trim()
  if (!trimmed || !URL.canParse(trimmed))
    return undefined
  const url = new URL(trimmed)
  return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : undefined
}

function toSubtitle(subtitle: ProcessedSubtitle): Subtitle {
  const downloadUrl = resolveNetworkDownloadUrl(subtitle.downloadUrl)
  return {
    id: subtitle.id,
    label: subtitle.title,
    srclang: subtitle.targetLanguage,
    source: 'Subtitle Cat',
    raw: subtitle.raw,
    format: subtitle.format,
    kind: 'subtitles' as const,
    ...(downloadUrl && { downloadUrl }),
  }
}

/** 通过 subtitleCat 获取字幕 */
async function getFromSubtitlecat(keyword: string, signal?: AbortSignal): Promise<SourceResult> {
  if (!keyword)
    return { subtitles: [], failed: false }

  const cached = await subtitleCache.getCache(keyword, 'zh-CN')
  if (cached) {
    return collectSubtitles(cached.map(toSubtitle))
  }

  signal?.throwIfAborted()
  let downloadFailed = false
  const res = await subtitlecat.fetchSubtitle(keyword, 'zh-CN', { signal, onDownloadError: () => downloadFailed = true })
  const result = await collectSubtitles(res.map(toSubtitle))
  result.failed ||= downloadFailed

  if (result.subtitles.length > 0 && !result.failed) {
    await subtitleCache.addCache(keyword, 'zh-CN', res.map(i => ({ ...i })))
  }

  return result
}

/** 通过迅雷获取字幕 */
async function getFromThunder(filename: string, signal?: AbortSignal): Promise<SourceResult> {
  if (!filename) {
    return { subtitles: [], failed: false }
  }
  let downloadFailed = false
  const res = await thunder.fetchSubtitle(filename, { signal, onDownloadError: () => downloadFailed = true })
  const result = await collectSubtitles(res.map((subtitle) => {
    const downloadUrl = resolveNetworkDownloadUrl(subtitle.downloadUrl)
    return {
      id: subtitle.id,
      label: subtitleLabel(subtitle.title, subtitle.format),
      srclang: 'zh-CN',
      source: 'Thunder',
      raw: subtitle.raw,
      format: subtitle.format,
      kind: 'subtitles' as const,
      ...(downloadUrl && { downloadUrl }),
    } satisfies Subtitle
  }))
  result.failed ||= downloadFailed
  return result
}

/** 字幕数据 */
export function useDataSubtitles() {
  const state = shallowRef<Subtitle[]>([])
  const isLoading = shallowRef(false)
  const isReady = shallowRef(false)
  const error = shallowRef<Error>()
  const failedSources = shallowRef<string[]>([])
  const resultsBySource = new Map<SourceName, Subtitle[]>()
  const folderFilesCache = new Map<string, { expiresAt: number, files: Share.Entity.FilesItem[] }>()
  let query: SubtitleQuery | undefined
  let revision = 0

  const fetchFolderSubtitleBlob = async (pickCode: string, signal?: AbortSignal): Promise<{ url: string, downloadUrl: string, raw: Blob }> => {
    const download = await drive115.video.getFileDownloadUrl(pickCode)
    const url = parseResourceUrl(download.url.url)
    if (url.protocol === 'http:' && url.origin !== globalThis.location?.origin)
      url.protocol = 'https:'
    const response = await fetchRequest.get(url.href, { signal })
    const arrayBuffer = await response.arrayBuffer()
    return {
      url: url.href,
      downloadUrl: download.url.url,
      raw: new Blob([arrayBuffer], { type: response.headers.get('content-type') ?? '' }),
    }
  }

  const getFolderSubtitleCandidates = async (cid: string, filename: string): Promise<Share.Entity.FilesItem[]> => {
    if (!cid || typeof drive115.file.getFiles !== 'function')
      return []
    const cached = folderFilesCache.get(cid)
    let folderFiles: Share.Entity.FilesItem[]
    if (cached && cached.expiresAt > Date.now()) {
      folderFiles = cached.files
    }
    else {
      folderFiles = await drive115.file.getFiles({ aid: 1, cid, offset: 0, limit: 200, show_dir: 0 })
        .then(res => res.data ?? [])
        .catch(() => [])
      if (folderFiles.length)
        folderFilesCache.set(cid, { expiresAt: Date.now() + FOLDER_FILES_CACHE_TTL_MS, files: folderFiles })
    }

    const stem = normalizeFileStem(filename)
    if (folderFiles.length >= 200 && stem && typeof drive115.file.searchFiles === 'function') {
      const searched = await drive115.file.searchFiles({
        aid: 1,
        cid,
        search_value: stem,
        offset: 0,
        limit: 50,
        fc_mix: 0,
        asc: 0,
        o: 'user_ptime',
      })
        .then(res => res.data ?? [])
        .catch(() => [])
      if (searched.length) {
        const merged = new Map<string, Share.Entity.FilesItem>()
        for (const item of [...folderFiles, ...searched]) {
          const key = getFilesItemId(item) || item.pc || item.n
          if (!merged.has(key))
            merged.set(key, item)
        }
        return [...merged.values()]
      }
    }
    return folderFiles
  }

  /** 通过 115 获取字幕（含 115 关联字幕与同目录外挂字幕文件，如 .ass/.ssa/.srt/.vtt） */
  const getFrom115 = async (pickcode: string, filename: string, cid: string): Promise<SourceResult> => {
    const moviesPromise = drive115.file.getMoviesSubtitle({
      pickcode,
    })
    const folderPromise = typeof drive115.video?.getFileDownloadUrl === 'function'
      ? getFolderSubtitleCandidates(cid, filename)
      : Promise.resolve([])

    const [res, folderFiles] = await Promise.all([moviesPromise, folderPromise])
    const existingIds = new Set<string>()
    const existingLabels = new Set<string>()

    const movieRequests: (Subtitle | Promise<Subtitle>)[] = res.data.list.map(async (subtitle) => {
      const id = subtitle.file_id || subtitle.sid
      const label = subtitleLabel(subtitle.title, subtitle.type)
      if (id)
        existingIds.add(id)
      if (label)
        existingLabels.add(label.toLowerCase())
      const url = parseResourceUrl(subtitle.url)
      const downloadUrl = url.protocol === 'http:' || url.protocol === 'https:' ? subtitle.url : undefined
      if (url.protocol === 'http:' && url.origin !== globalThis.location?.origin)
        url.protocol = 'https:'
      const isUpload = !!subtitle.file_id
      const response = await fetchRequest.get(url.href)
      const arrayBuffer = await response.arrayBuffer()
      const blob = new Blob([arrayBuffer], { type: response.headers.get('content-type') ?? '' })
      return {
        id,
        url: url.href,
        ...(downloadUrl && { downloadUrl }),
        raw: blob,
        label,
        source: isUpload ? 'Upload' : 'Built-in',
        srclang: subtitle.language || 'zh-CN',
        format: subtitle.type,
        kind: 'subtitles' as const,
      } satisfies Subtitle
    })

    const siblingSubtitles = folderFiles
      .filter((item): item is Share.Entity.FileItem => {
        if (item.fc !== 1 || !item.pc)
          return false
        const format = getSubtitleFileFormat(item)
        if (!format)
          return false
        const label = subtitleLabel(item.n, format)
        return !existingIds.has(item.fid) && !existingLabels.has(label.toLowerCase())
      })
      .sort((a, b) => shareStemPrefix(filename, b.n) - shareStemPrefix(filename, a.n))
      .slice(0, MAX_FOLDER_SUBTITLES)

    const siblingRequests: (Subtitle | Promise<Subtitle>)[] = siblingSubtitles.map((item) => {
      const format = getSubtitleFileFormat(item)!
      const id = getFilesItemId(item) || `folder-subtitle:${item.pc}`
      const label = subtitleLabel(item.n, format)
      if (shareStemPrefix(filename, item.n) >= 2) {
        return fetchFolderSubtitleBlob(item.pc).then(loaded => ({
          id,
          url: loaded.url,
          downloadUrl: loaded.downloadUrl,
          raw: loaded.raw,
          label,
          source: 'Upload',
          srclang: 'zh-CN',
          format,
          kind: 'subtitles' as const,
        } satisfies Subtitle))
      }

      let pendingLoad: Promise<Blob> | undefined
      return {
        id,
        label,
        source: 'Upload',
        srclang: 'zh-CN',
        format,
        kind: 'subtitles' as const,
        load: (signal: AbortSignal) => {
          pendingLoad ??= fetchFolderSubtitleBlob(item.pc, signal)
            .then(loaded => loaded.raw)
            .catch((err) => {
              pendingLoad = undefined
              throw err
            })
          return pendingLoad
        },
      } satisfies Subtitle
    })

    return collectSubtitles([...movieRequests, ...siblingRequests])
  }

  async function search(delay: number, nextQuery: SubtitleQuery, sources: readonly SourceName[]): Promise<Subtitle[]> {
    const current = ++revision
    if (query?.pickcode !== nextQuery.pickcode) {
      resultsBySource.clear()
      state.value = []
      failedSources.value = []
      isReady.value = false
    }
    query = nextQuery
    isLoading.value = true
    error.value = undefined
    const failed = new Set(failedSources.value.filter(source => !sources.includes(source as SourceName)))
    failedSources.value = sourceNames.filter(source => failed.has(source))

    if (delay > 0)
      await new Promise(resolve => setTimeout(resolve, delay))
    if (current !== revision)
      return []

    const { pickcode, filename, keyword, cid } = nextQuery
    const preference = await subtitlePreference.getPreference(pickcode)
    if (current !== revision)
      return []

    const loaders: Record<SourceName, () => Promise<SourceResult>> = {
      'Subtitle Cat': () => getFromSubtitlecat(keyword),
      '迅雷': () => getFromThunder(filename),
      '115': () => getFrom115(pickcode, filename, cid),
    }

    await Promise.all(sources.map(async (source) => {
      let result: SourceResult
      try {
        result = await loaders[source]()
      }
      catch {
        result = { subtitles: [], failed: true }
      }
      if (current !== revision)
        return

      if (result.failed)
        failed.add(source)
      else
        failed.delete(source)
      failedSources.value = sourceNames.filter(source => failed.has(source))

      /** 重试只补充新结果，正在使用的字幕保持原对象与内容。 */
      const previous = resultsBySource.get(source) ?? []
      const merged = new Map(previous.map(subtitle => [subtitle.id, subtitle]))
      for (const subtitle of result.subtitles) {
        if (!merged.has(subtitle.id)) {
          merged.set(subtitle.id, {
            ...subtitle,
            default: preference?.id === subtitle.id,
            ...(preference?.id === subtitle.id && { delay: preference.delay }),
          })
        }
      }
      if (merged.size > previous.length) {
        resultsBySource.set(source, [...merged.values()])
        state.value = rankSubtitles(sourceNames.flatMap(name => resultsBySource.get(name) ?? []), filename, keyword)
        isReady.value = true
      }
    }))

    if (current !== revision)
      return []
    isLoading.value = false
    isReady.value = true
    if (!state.value.length && failedSources.value.length)
      error.value = new Error('字幕获取失败，请重试')
    return state.value
  }

  function execute(delay: number, pickcode: string, filename = '', keyword = '', cid = '') {
    if (!pickcode) {
      clear()
      return Promise.resolve([])
    }
    return search(delay, { pickcode, filename, keyword, cid }, sourceNames)
  }

  function retry() {
    if (!query)
      return Promise.resolve(state.value)
    const sources = sourceNames.filter(source => failedSources.value.includes(source))
    return search(0, query, sources.length ? sources : sourceNames)
  }

  function clear() {
    revision++
    query = undefined
    resultsBySource.clear()
    state.value = []
    failedSources.value = []
    error.value = undefined
    isLoading.value = false
    isReady.value = false
  }

  return {
    state,
    isLoading,
    isReady,
    error,
    failedSources,
    execute,
    retry,
    clear,
  }
}

/** 主动搜索独立于自动匹配；搜索结果经用户确认后才加入播放器。 */
export async function searchOnlineSubtitles(keyword: string, signal: AbortSignal) {
  signal.throwIfAborted()
  keyword = keyword.trim()
  if (!keyword)
    return { subtitles: [], failedSources: [] }
  const sources = ['Subtitle Cat', '迅雷']
  const results = await Promise.allSettled([
    getFromSubtitlecat(keyword, signal),
    getFromThunder(keyword, signal),
  ])
  signal.throwIfAborted()
  return {
    subtitles: [...new Map(results.flatMap(result => result.status === 'fulfilled' ? result.value.subtitles : []).map(item => [item.id, item])).values()],
    failedSources: sources.filter((_, index) => results[index].status === 'rejected' || (results[index].status === 'fulfilled' && results[index].value.failed)),
  }
}
