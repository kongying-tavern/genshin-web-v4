import { liveQuery } from 'dexie'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue'
import {
  ownerIdSchema,
  settingRegistry,
  type OwnerId,
  type SettingKey,
  type SettingValue,
} from '@/database/schemas/settings'
import {
  readSettings,
  writeSetting,
  type SettingChange,
  type SettingState,
  type SettingsSnapshot,
} from '@/database/user-settings'

export const useSettingStore = defineStore('setting', () => {
  const owner = ref<OwnerId>('device')
  const device = shallowRef<SettingsSnapshot>()
  const account = shallowRef<SettingsSnapshot>()
  const target = computed(() => (owner.value === 'device' ? device.value : account.value))
  const readErrors = shallowReactive(new Set<OwnerId>())
  const writeErrors = shallowReactive(new Map<SettingKey, string>())

  function observe(id: OwnerId, layer: typeof device) {
    layer.value = undefined
    readErrors.delete(id)
    return liveQuery(() => readSettings(id)).subscribe({
      next: (snapshot) => {
        layer.value = snapshot
      },
      error: () => {
        layer.value = undefined
        readErrors.add(id)
      },
    })
  }

  const deviceSubscription = observe('device', device)
  onScopeDispose(() => deviceSubscription.unsubscribe())
  watch(
    owner,
    (id, _, onCleanup) => {
      writeErrors.clear()
      account.value = undefined
      if (id === 'device') return
      const subscription = observe(id, account)
      onCleanup(() => {
        subscription.unsubscribe()
        readErrors.delete(id)
      })
    },
    { flush: 'sync' },
  )

  function setOwner(id: OwnerId) {
    owner.value = ownerIdSchema.parse(id)
  }

  function get<K extends SettingKey>(key: K): SettingValue<K> {
    const selected: SettingState<K> | undefined = account.value?.[key]
    if (selected?.mode === 'override') return selected.value
    const shared: SettingState<K> | undefined = device.value?.[key]
    if (shared?.mode === 'override') return shared.value
    return settingRegistry[key].defaultValue as SettingValue<K>
  }

  function canEdit(key: SettingKey) {
    const state = target.value?.[key]
    return !!state && state.mode !== 'blocked'
  }

  function errorFor(key: SettingKey) {
    if (readErrors.has(owner.value)) return '读取本地设置失败，请刷新重试。'
    const state = target.value?.[key]
    if (state?.mode === 'blocked')
      return state.reason === 'future'
        ? '此设置来自较新版本，请升级应用后编辑。'
        : '无法读取此设置，已保留原始数据。'
    return writeErrors.get(key) ?? null
  }

  // 同一行的连续编辑承接上一次成功提交的修订号。遇到冲突时，一起丢弃排队的旧编辑。
  const pending = new Map<OwnerId, Map<SettingKey, Promise<number | undefined>>>()
  // 颜色拾取等持续编辑需要记住开始时的修订号，包含本页尚未完成的提交。
  function revisionFor(key: SettingKey) {
    return pending.get(owner.value)?.get(key) ?? target.value?.[key].revision
  }

  async function save<K extends SettingKey>(
    key: K,
    change: SettingChange<K>,
    expectedRevision?: ReturnType<typeof revisionFor>,
  ): Promise<boolean> {
    const id = owner.value
    const state = target.value?.[key]
    if (!state || state.mode === 'blocked') return false
    const queue = pending.get(id) ?? new Map<SettingKey, Promise<number | undefined>>()
    pending.set(id, queue)
    const previous = queue.get(key)
    writeErrors.delete(key)

    const commit = async () => {
      const baseRevision = previous ? await previous : state.revision
      if (baseRevision === undefined) return
      const revision = expectedRevision === undefined ? baseRevision : await expectedRevision
      if (revision === undefined) return
      try {
        const result = await writeSetting(id, key, revision, change)
        // 账号可能已在等待事务时切换，仅更新仍在展示的层。
        const layer = id === 'device' ? device : id === owner.value ? account : undefined
        if (layer?.value) layer.value = { ...layer.value, [key]: result.state }
        if (result.status === 'ok') return result.state.revision
        if (owner.value === id && result.status !== 'blocked') {
          writeErrors.set(
            key,
            result.status === 'conflict'
              ? '此设置已在其他页面修改，已载入最新值，请重新选择。'
              : '设置值无效，请重新选择。',
          )
        }
      } catch {
        if (owner.value === id) writeErrors.set(key, '保存设置失败，请重试。')
      }
    }
    const task = commit()
    queue.set(key, task)
    const revision = await task
    if (queue.get(key) === task) queue.delete(key)
    if (queue.size === 0) pending.delete(id)
    return revision !== undefined
  }

  return {
    ownerId: computed(() => owner.value),
    theme: computed(() => get('app.theme')),
    locale: computed(() => get('app.locale')),
    brandColor: computed(() => get('app.brandColor')),
    get,
    setOwner,
    canEdit,
    errorFor,
    revisionFor,
    isInherited: (key: SettingKey) => target.value?.[key].mode === 'inherit',
    set: <K extends SettingKey>(
      key: K,
      value: SettingValue<K>,
      expectedRevision?: ReturnType<typeof revisionFor>,
    ) => save(key, { mode: 'override', value }, expectedRevision),
    reset: (key: SettingKey) => save(key, { mode: 'inherit' }),
  }
})
