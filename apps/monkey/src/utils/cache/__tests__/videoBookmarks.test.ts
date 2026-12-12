// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearVideoBookmarks,
  findAdjacentBookmark,
  getVideoBookmarks,
  hasBookmarkNear,
  removeVideoBookmark,
  toggleVideoBookmark,
  updateVideoBookmarkLabel,
} from '../videoBookmarks'

describe('videoBookmarks', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('adds, sorts, detects nearby, and toggles bookmarks per video', () => {
    expect(getVideoBookmarks('pick-1')).toEqual([])

    const first = toggleVideoBookmark('pick-1', 120)
    expect(first.added).toBe(true)
    expect(first.bookmarks).toEqual([{ time: 120 }])

    const second = toggleVideoBookmark('pick-1', 35)
    expect(second.added).toBe(true)
    expect(second.bookmarks).toEqual([{ time: 35 }, { time: 120 }])
    expect(hasBookmarkNear(second.bookmarks, 37)).toBe(true)
    expect(hasBookmarkNear(second.bookmarks, 50)).toBe(false)

    const removed = toggleVideoBookmark('pick-1', 121)
    expect(removed.added).toBe(false)
    expect(removed.time).toBe(120)
    expect(getVideoBookmarks('pick-1')).toEqual([{ time: 35 }])
  })

  it('updates labels, removes single, clears all, and finds adjacent bookmarks', () => {
    toggleVideoBookmark('pick-2', 30)
    toggleVideoBookmark('pick-2', 90)
    toggleVideoBookmark('pick-2', 180)

    const labeled = updateVideoBookmarkLabel('pick-2', 90, '  高能片段  ')
    expect(labeled).toEqual([
      { time: 30 },
      { time: 90, label: '高能片段' },
      { time: 180 },
    ])

    expect(findAdjacentBookmark(labeled, 10, 1)).toEqual({ time: 30 })
    expect(findAdjacentBookmark(labeled, 30, 1)).toEqual({ time: 90, label: '高能片段' })
    expect(findAdjacentBookmark(labeled, 180, 1)).toBeUndefined()
    expect(findAdjacentBookmark(labeled, 180, -1)).toEqual({ time: 90, label: '高能片段' })
    expect(findAdjacentBookmark(labeled, 30, -1)).toBeUndefined()

    const clearedLabel = updateVideoBookmarkLabel('pick-2', 90, '   ')
    expect(clearedLabel[1]).toEqual({ time: 90 })

    const afterRemove = removeVideoBookmark('pick-2', 90)
    expect(afterRemove).toEqual([{ time: 30 }, { time: 180 }])

    expect(clearVideoBookmarks('pick-2')).toEqual([])
    expect(getVideoBookmarks('pick-2')).toEqual([])
  })
})
