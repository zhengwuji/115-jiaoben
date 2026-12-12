export const projectionCodes = new Set(['vr180', 'vr360'])

const metadataCategories = {
  content: ['xxx'],
  quality: ['hd', 'fhd', 'uhd', 'hdr', '4k', '8k'],
  source: ['web-dl', 'webrip', 'bluray'],
  container: ['mp4', 'mkv'],
  codec: ['h264', 'h265', 'x264', 'x265'],
  audioCodec: ['dts', 'aac', 'ac3', 'eac3', 'ddp', 'flac', 'truehd', 'atmos', 'lpcm'],
  releaseGroup: ['rarbg', 'vaccine', 'ktr'],
  projection: [...projectionCodes],
}
const metadataTags = new Set(Object.values(metadataCategories).flat())

const domainSuffixes = ['com', 'net', 'org', 'tv', 'cc', 'la', 'me', 'info', 'biz', 'cn', 'co', 'io', 'in', 'xyz', 'top', 'club', 'site', 'online']
const containerPattern = '(?:mp4|mkv|avi|wmv|mov|flv|rmvb|webm|m4v)'
/** 清理顺序有意义：独立社交账号与体积标签在域名和扩展名之前清理。 */
const filenameCleanupRules = [
  { pattern: /(?<![.\w\]])@[a-z]{2,}\d{2,}(?=$|[^a-z\d-])/gi, replacement: ' ' },
  { pattern: new RegExp(String.raw`(?:^|(?<=[^a-z\d]))${containerPattern}[-_\s]*\d+(?:\.\d+)?\s*[kmgt]i?b?(?=$|[^a-z\d])`, 'gi'), replacement: ' ' },
  { pattern: new RegExp(String.raw`(?:[a-z\d]+\.)+(?:${domainSuffixes.join('|')})(?![a-z\d])`, 'gi'), replacement: ' ' },
  { pattern: /\.\w+$/, replacement: '' },
  { pattern: /@\w+@/g, replacement: ' ' },
  { pattern: /share_\w{32}/gi, replacement: ' ' },
  { pattern: /\b(?:BDRIP|HDR)\b/gi, replacement: ' ' },
]

export function cleanFilename(filename: string): string | null {
  if (/\.url$/i.test(filename))
    return null
  let result = filename
  for (const { pattern, replacement } of filenameCleanupRules)
    result = result.replace(pattern, replacement)
  return result
}

/** 画质标签后的宽高参数不是影片代码，单独的数字候选不受影响。 */
export function isResolutionMetadata({ prefix, serial, rest }: { prefix: string, serial: string, rest: string }): boolean {
  return metadataCategories.quality.includes(prefix.toLowerCase())
    && /^\d{3,4}$/.test(serial)
    && /^[-_\s]+\d{3,4}(?![a-z\d])/i.test(rest)
}

const leadingTagPattern = /^(?:[\s@]+|\[([^\]]*)\]|【([^】]*)】)/

/** 只跳过不含编号的标签与词典中明确的媒体标签，保留前置番号。 */
export function stripLeadingMetadata(filename: string): string {
  let remaining = filename
  while (true) {
    const match = remaining.match(leadingTagPattern)
    if (!match)
      return remaining

    const tag = (match[1] ?? match[2])?.trim().toLowerCase()
    if (tag !== undefined && /\d/.test(tag) && !metadataTags.has(tag) && !/^\d{3,4}p$/.test(tag))
      return remaining

    remaining = remaining.slice(match[0].length)
  }
}
