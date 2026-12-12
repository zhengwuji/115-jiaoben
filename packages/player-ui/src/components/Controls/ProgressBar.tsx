import type { usePipProgress } from '../../hooks/pictureInPicture/usePipProgress'
import { format } from '@115master/utils'
import { computed, defineComponent, ref, watch } from 'vue'
import { usePlayerContext } from '../../hooks/usePlayerProvide'
import Thumbnail from '../Thumbnail/index'
import { ProgressTrack } from './ProgressTrack'
import ThumbnailDebugRuler from './ThumbnailDebugRuler'
import { TimelineSlider } from './TimelineSlider'

export function PipProgressBar({ timeline }: { timeline: ReturnType<typeof usePipProgress> }) {
  const enabled = timeline.canSeek.value
  return (
    <div
      class={['rounded-field relative flex h-5 touch-none items-center outline-offset-2 focus-visible:outline-2 focus-visible:outline-white', enabled && 'cursor-pointer']}
      data-app-player-progress-track=""
      role="slider"
      tabindex={enabled ? 0 : -1}
      aria-label="播放进度"
      aria-disabled={!enabled}
      aria-valuemin={0}
      aria-valuemax={timeline.duration.value}
      aria-valuenow={Math.round(timeline.fraction.value * timeline.duration.value)}
      aria-valuetext={format.durationFromSeconds(timeline.elapsed.value)}
      onPointerdown={timeline.handlePointerDown}
      onPointermove={timeline.handlePointerMove}
      onPointerup={timeline.handlePointerUp}
      onPointercancel={timeline.cancelDrag}
      onLostpointercapture={timeline.cancelDrag}
      onKeydown={timeline.handleKey}
    >
      <ProgressTrack layout="pip" fraction={timeline.fraction.value} pending={timeline.dragging.value} />
    </div>
  )
}

export default defineComponent({
  name: 'ProgressBar',
  props: {
    immersive: Boolean,
  },

  setup(props) {
    const { progressBar, playerCore, rootProps, logger } = usePlayerContext()

    /** 缩略图组件引用 */
    const thumbnailRef = ref<{ getCurrentFrameTime?: () => number | null } | null>(null)

    /** 是否可以播放 */
    const canplay = computed(() => {
      return playerCore.value?.canplay ?? false
    })

    /** 从 hook 中解构所有需要的状态和方法 */
    const {
      progressBarWidth,
      displayedProgress,
      isDragging,
      isPositionPending,
      dragProgress,
      previewTime,
      previewProgress,
      isPreviewVisible,
      setThumbnailRef,
    } = progressBar

    function seek(seconds: number) {
      void playerCore.value?.seek(seconds).catch(error => logger.warn('进度条跳转失败', error))
    }

    const bookmarkMarkers = computed(() => {
      const duration = playerCore.value?.duration ?? 0
      const list = rootProps.bookmarks
      if (!list?.length || !Number.isFinite(duration) || duration <= 0)
        return []
      return list
        .filter(item => Number.isFinite(item.time) && item.time >= 0 && item.time <= duration)
        .map(item => ({
          time: item.time,
          fraction: Math.min(1, Math.max(0, item.time / duration)),
          label: item.label || `书签 ${format.durationFromSeconds(item.time)}`,
        }))
    })

    /** 将 thumbnailRef 传递给 hook */
    watch(thumbnailRef, (newRef) => {
      if (!props.immersive)
        setThumbnailRef(newRef)
    }, { immediate: true })

    return () => (
      <div
        class={props.immersive
          ? 'ui-z-elevated pointer-events-none absolute inset-x-0 bottom-0 hidden data-[canplay=true]:block'
          : 'relative w-full min-w-0 data-[canplay=false]:opacity-0'}
        aria-hidden={props.immersive || undefined}
        inert={(!props.immersive && !canplay.value) || undefined}
        data-dragging={isDragging.value}
        data-canplay={canplay.value}
      >
        {props.immersive
          ? (
              <div class="relative flex h-1 items-center" data-app-player-progress-track="">
                <ProgressTrack layout="immersive" fraction={displayedProgress.value / 100} pending={isPositionPending.value} />
              </div>
            )
          : (
              <TimelineSlider
                class="rounded-field relative h-10 w-full min-w-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
                progressBar={progressBar}
                label="播放进度"
                enabled={canplay.value}
                seekSeconds={rootProps.seekSeconds}
                onSeek={seek}
              >
                <div class="relative flex w-full items-center">
                  <ProgressTrack
                    layout="main"
                    fraction={displayedProgress.value / 100}
                    pending={isPositionPending.value}
                    preview={{ visible: isPreviewVisible.value && !isDragging.value, fraction: previewProgress.value / 100 }}
                  />
                  {bookmarkMarkers.value.map(marker => (
                    <button
                      key={marker.time}
                      type="button"
                      data-app-player-bookmark=""
                      aria-label={marker.label}
                      title={marker.label}
                      class="absolute top-1/2 z-10 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-amber-400 shadow-[0_0_4px_rgb(0_0_0_/0.65)] ring-1 ring-black/40 transition-transform hover:scale-125 focus-visible:scale-125 focus-visible:outline-2 focus-visible:outline-white"
                      style={{ left: `${marker.fraction * 100}%` }}
                      onPointerdown={(event: PointerEvent) => event.stopPropagation()}
                      onMousedown={(event: MouseEvent) => event.stopPropagation()}
                      onClick={(event: MouseEvent) => {
                        event.preventDefault()
                        event.stopPropagation()
                        seek(marker.time)
                      }}
                    />
                  ))}
                </div>
              </TimelineSlider>
            )}
        {!props.immersive && rootProps.thumbnailDebug && <ThumbnailDebugRuler snapshot={rootProps.thumbnailDebug} timelineDuration={playerCore.value?.duration} />}
        {/* 缩略图预览 */}
        {!props.immersive && (
          <Thumbnail
            ref={thumbnailRef}
            visible={isPreviewVisible.value || isDragging.value}
            position={isDragging.value ? dragProgress.value : previewProgress.value}
            time={previewTime.value}
            progressBarWidth={progressBarWidth.value}
          />
        )}
      </div>
    )
  },
})
