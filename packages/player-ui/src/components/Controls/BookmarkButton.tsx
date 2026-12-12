import type { PopupPlacement } from '@115master/ui'
import { Button, Input, NavigationStack, Popup } from '@115master/ui'
import { format } from '@115master/utils'
import { useElementBounding, useWindowSize } from '@vueuse/core'
import { computed, defineComponent, nextTick, shallowRef, useId, watch } from 'vue'
import { usePlayerContext } from '../../hooks/usePlayerProvide'
import { I, Icon } from '../../icons'
import PlayerControlSurface, { PLAYER_CONTROL_PANEL_GAP, usePlayerControlSurfaceAnchor } from './PlayerControlSurface'

export default defineComponent({
  name: 'BookmarkButton',

  setup() {
    const { playerCore, rootProps, logger } = usePlayerContext()
    const { surface, anchor } = usePlayerControlSurfaceAnchor()
    const open = shallowRef(false)
    const editingTime = shallowRef<number | null>(null)
    const draftLabel = shallowRef('')
    const id = useId()
    const bounds = useElementBounding(anchor)
    const viewport = useWindowSize()
    const viewportClearance = PLAYER_CONTROL_PANEL_GAP + 10

    const bookmarks = computed(() => rootProps.bookmarks ?? [])
    const canplay = computed(() => playerCore.value?.canplay ?? false)

    const popupLayout = computed(() => {
      const above = Math.max(0, bounds.top.value - viewportClearance)
      const below = Math.max(0, viewport.height.value - bounds.bottom.value - viewportClearance)
      const placement: PopupPlacement = above >= 160 || above >= below ? 'top-end' : 'bottom-end'
      const maxHeight = Math.min(400, placement === 'top-end' ? above : below)
      return { placement, maxHeight }
    })

    watch(bookmarks, (list) => {
      if (editingTime.value !== null && !list.some(item => item.time === editingTime.value))
        editingTime.value = null
      if (!list.length)
        open.value = false
    })

    function seekToBookmark(seconds: number) {
      void playerCore.value?.seek(seconds).catch(error => logger.warn('书签跳转失败', error))
    }

    function startEdit(time: number, label?: string) {
      editingTime.value = time
      draftLabel.value = label ?? ''
      void nextTick()
    }

    function commitEdit(time: number) {
      rootProps.onUpdateBookmarkLabel?.(time, draftLabel.value)
      editingTime.value = null
    }

    function cancelEdit() {
      editingTime.value = null
      draftLabel.value = ''
    }

    function toggleList() {
      editingTime.value = null
      open.value = !open.value
    }

    return () => {
      if (!rootProps.onToggleBookmark)
        return null

      const list = bookmarks.value

      return (
        <>
          <PlayerControlSurface ref={surface} toolbar>
            <Button
              variant="ghost"
              shape="circle"
              class={['x-player-toolbar-button', rootProps.bookmarkActive && 'text-amber-400']}
              aria-label="书签"
              aria-pressed={rootProps.bookmarkActive}
              title={rootProps.bookmarkTitle || (rootProps.bookmarkActive ? '移除当前书签' : '添加进度条书签')}
              disabled={!canplay.value}
              onClick={() => rootProps.onToggleBookmark?.(playerCore.value?.currentTime ?? 0)}
            >
              <Icon class="x-player-toolbar-icon" name={rootProps.bookmarkActive ? I.BOOKMARK_FILL : I.BOOKMARK} size="custom" />
            </Button>
            {list.length > 0 && (
              <Button
                variant="ghost"
                shape="circle"
                class={['x-player-toolbar-button', open.value && 'bg-base-content/15']}
                aria-label="书签列表"
                aria-expanded={open.value}
                aria-controls={id}
                title={`书签列表 (${list.length})`}
                disabled={!canplay.value}
                onClick={toggleList}
              >
                <Icon class="x-player-toolbar-icon" name={I.LIST} size="custom" />
              </Button>
            )}
          </PlayerControlSurface>

          <Popup
            {...{ id }}
            open={open.value}
            onUpdate:open={value => open.value = value}
            anchor={anchor.value}
            placement={popupLayout.value.placement}
            gap={PLAYER_CONTROL_PANEL_GAP}
            aria-label="进度条书签列表"
            material="none"
            class="flex w-72 max-w-[calc(100vw-1.25rem)]"
            style={{ maxHeight: `${popupLayout.value.maxHeight}px` }}
          >
            <div class="ui-surface-floating flex min-h-0 w-full flex-col overflow-hidden rounded-2xl">
              <NavigationStack
                size="sm"
                showHeader
                edgeFade
                title={`书签 (${list.length})`}
                pageKey="bookmarks"
                depth={0}
                closeLabel="关闭书签列表"
                onDismiss={() => open.value = false}
                v-slots={{
                  actions: () => rootProps.onClearBookmarks && list.length > 0
                    ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          class="text-base-content/70 hover:text-error rounded-lg"
                          aria-label="清空书签"
                          onClick={() => {
                            rootProps.onClearBookmarks?.()
                            open.value = false
                          }}
                        >
                          清空
                        </Button>
                      )
                    : null,
                }}
              >
                <div class="-mx-1 flex max-h-64 flex-col gap-1 overflow-y-auto" role="list" aria-label="书签列表">
                  {list.map((item) => {
                    const timeText = format.durationFromSeconds(item.time)
                    const isEditing = editingTime.value === item.time
                    return (
                      <div
                        key={item.time}
                        role="listitem"
                        class="hover:bg-base-content/10 flex min-h-9 items-center gap-1 rounded-lg px-2 py-1"
                        data-app-bookmark-item={item.time}
                      >
                        {isEditing
                          ? (
                              <form
                                class="flex min-w-0 flex-1 items-center gap-1"
                                onSubmit={(event: Event) => {
                                  event.preventDefault()
                                  commitEdit(item.time)
                                }}
                              >
                                <span class="ui-font-time text-base-content/60 shrink-0 text-xs">{timeText}</span>
                                <Input
                                  size="xs"
                                  class="min-w-0 flex-1"
                                  aria-label={`书签 ${timeText} 备注`}
                                  placeholder="输入书签备注"
                                  modelValue={draftLabel.value}
                                  onUpdate:modelValue={val => draftLabel.value = String(val ?? '')}
                                  onKeydown={(event: KeyboardEvent) => {
                                    if (event.key === 'Escape') {
                                      event.stopPropagation()
                                      cancelEdit()
                                    }
                                  }}
                                />
                                <Button
                                  type="submit"
                                  size="xs"
                                  shape="circle"
                                  variant="ghost"
                                  aria-label="保存书签备注"
                                  title="保存"
                                >
                                  <Icon name={I.CHECK} size="sm" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  shape="circle"
                                  variant="ghost"
                                  aria-label="取消编辑"
                                  title="取消"
                                  onClick={cancelEdit}
                                >
                                  <Icon name={I.CLOSE} size="sm" aria-hidden="true" />
                                </Button>
                              </form>
                            )
                          : (
                              <>
                                <button
                                  type="button"
                                  class="hover:text-primary flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                                  title={`跳转到 ${timeText}`}
                                  onClick={() => seekToBookmark(item.time)}
                                >
                                  <span class="ui-font-time shrink-0 font-medium text-amber-400">{timeText}</span>
                                  <span class="min-w-0 flex-1 truncate">{item.label || '未命名书签'}</span>
                                </button>
                                {rootProps.onUpdateBookmarkLabel && (
                                  <Button
                                    size="xs"
                                    shape="circle"
                                    variant="ghost"
                                    class="shrink-0 opacity-70 hover:opacity-100"
                                    aria-label={`编辑书签 ${timeText}`}
                                    title="编辑备注"
                                    onClick={() => startEdit(item.time, item.label)}
                                  >
                                    <Icon name={I.EDIT} size="sm" aria-hidden="true" />
                                  </Button>
                                )}
                                {rootProps.onRemoveBookmark && (
                                  <Button
                                    size="xs"
                                    shape="circle"
                                    variant="ghost"
                                    class="hover:text-error shrink-0 opacity-70 hover:opacity-100"
                                    aria-label={`删除书签 ${timeText}`}
                                    title="删除书签"
                                    onClick={() => rootProps.onRemoveBookmark?.(item.time)}
                                  >
                                    <Icon name={I.TRASH} size="sm" aria-hidden="true" />
                                  </Button>
                                )}
                              </>
                            )}
                      </div>
                    )
                  })}
                </div>
              </NavigationStack>
            </div>
          </Popup>
        </>
      )
    }
  },
})
