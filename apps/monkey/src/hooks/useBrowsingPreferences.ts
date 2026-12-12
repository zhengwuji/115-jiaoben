import { computed, shallowRef } from 'vue'
import { userSettings } from '@/utils/userSettings'

export type BrowsingPreferenceKey
  = | 'enableFilelistPreview'
    | 'enableCardHoverVideoPreview'
    | 'autoPlayNextAfterDelete'
    | 'autoEnterMasterSpace'
    | 'enableMagnetOfflineTask'
    | 'showOfficialMoviePreview'
    | 'showOfficialActressAvatar'
    | 'showDriveActressAvatar'
    | 'showPlayerMovieInfo'

function createPreference<K extends BrowsingPreferenceKey | 'imageClickZoom'>(key: K) {
  const value = shallowRef(userSettings.value[key])
  userSettings.watch(key, (_, next) => value.value = next)
  return computed({
    get: () => value.value,
    set: next => userSettings.value[key] = next,
  })
}

const preferences = {
  enableFilelistPreview: createPreference('enableFilelistPreview'),
  enableCardHoverVideoPreview: createPreference('enableCardHoverVideoPreview'),
  autoPlayNextAfterDelete: createPreference('autoPlayNextAfterDelete'),
  autoEnterMasterSpace: createPreference('autoEnterMasterSpace'),
  enableMagnetOfflineTask: createPreference('enableMagnetOfflineTask'),
  showOfficialMoviePreview: createPreference('showOfficialMoviePreview'),
  showOfficialActressAvatar: createPreference('showOfficialActressAvatar'),
  showDriveActressAvatar: createPreference('showDriveActressAvatar'),
  showPlayerMovieInfo: createPreference('showPlayerMovieInfo'),
  imageClickZoom: createPreference('imageClickZoom'),
}

export function useBrowsingPreferences() {
  return preferences
}
