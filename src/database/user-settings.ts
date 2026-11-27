import * as z from 'zod'
import { db } from './index'
import {
  ownerIdSchema,
  settingHeaderSchema,
  settingKeys,
  settingRegistry,
  settingRowSchema,
  type OwnerId,
  type SettingKey,
  type SettingValue,
} from './schemas/settings'

export type SettingChange<K extends SettingKey> =
  | { mode: 'override'; value: SettingValue<K> }
  | { mode: 'inherit' }

export type SettingState<K extends SettingKey> =
  | (SettingChange<K> & { revision: number })
  | { mode: 'blocked'; reason: 'invalid' | 'future' | 'migration'; revision: number }

export type SettingsSnapshot = { [K in SettingKey]: SettingState<K> }

export interface WriteResult<K extends SettingKey> {
  status: 'ok' | 'conflict' | 'blocked' | 'invalid'
  state: SettingState<K>
}

const revisionSchema = z.int().nonnegative()
const changeSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('override'), value: z.unknown() }),
  z.strictObject({ mode: z.literal('inherit') }),
])

function readRow<K extends SettingKey>(ownerId: OwnerId, key: K, raw: unknown): SettingState<K> {
  if (raw === undefined) return { mode: 'inherit', revision: 0 }

  const definition = settingRegistry[key]
  const header = settingHeaderSchema.safeParse(raw)
  if (!header.success) return { mode: 'blocked', reason: 'invalid', revision: 0 }
  const { revision, schemaVersion } = header.data
  if (schemaVersion > definition.schemaVersion) {
    return { mode: 'blocked', reason: 'future', revision }
  }

  const row = settingRowSchema.safeParse(raw)
  if (!row.success || row.data.ownerId !== ownerId || row.data.settingKey !== key) {
    return { mode: 'blocked', reason: 'invalid', revision }
  }
  if (row.data.mode === 'inherit') return { mode: 'inherit', revision }

  let value = row.data.settingValue
  try {
    for (let version = schemaVersion; version < definition.schemaVersion; version++) {
      const step = definition.migrations[version]
      if (!step) return { mode: 'blocked', reason: 'migration', revision }
      value = step.migrate(step.schema.parse(value))
    }
    // TypeScript widens schema.parse's result to the union of all registered settings.
    const parsed = definition.schema.parse(value) as SettingValue<K>
    return { mode: 'override', value: parsed, revision }
  } catch {
    const reason = schemaVersion < definition.schemaVersion ? 'migration' : 'invalid'
    return { mode: 'blocked', reason, revision }
  }
}

/** Safe to observe with Dexie.liveQuery. Conversion is persisted on the next edit. */
export async function readSettings(ownerId: OwnerId): Promise<SettingsSnapshot> {
  ownerIdSchema.parse(ownerId)
  const rows = await db.userSettings.bulkGet(settingKeys.map((key) => [ownerId, key]))
  const entries = settingKeys.map((key, index) => [key, readRow(ownerId, key, rows[index])])
  return Object.fromEntries(entries) as SettingsSnapshot
}

export async function writeSetting<K extends SettingKey>(
  ownerId: OwnerId,
  key: K,
  expectedRevision: number,
  change: SettingChange<K>,
): Promise<WriteResult<K>> {
  ownerIdSchema.parse(ownerId)
  if (!Object.hasOwn(settingRegistry, key)) throw new TypeError('Unknown setting key')
  return db.transaction('rw', db.userSettings, async () => {
    const raw = await db.userSettings.get([ownerId, key])
    const state = readRow(ownerId, key, raw)
    if (state.mode === 'blocked') return { status: 'blocked', state }
    if (!revisionSchema.safeParse(expectedRevision).success) return { status: 'invalid', state }
    if (state.revision !== expectedRevision) return { status: 'conflict', state }

    const input = changeSchema.safeParse(change)
    if (!input.success) return { status: 'invalid', state }
    if (state.mode === 'inherit' && input.data.mode === 'inherit') return { status: 'ok', state }

    const definition = settingRegistry[key]
    const revision = expectedRevision + 1
    if (!Number.isSafeInteger(revision)) return { status: 'blocked', state }
    const metadata = {
      ownerId,
      settingKey: key,
      schemaVersion: definition.schemaVersion,
      revision,
      updatedAt: Date.now(),
    }
    if (input.data.mode === 'inherit') {
      await db.userSettings.put({ ...metadata, mode: 'inherit' })
      return { status: 'ok', state: { mode: 'inherit', revision } }
    }

    const value = definition.schema.safeParse(input.data.value)
    if (!value.success) return { status: 'invalid', state }
    await db.userSettings.put({ ...metadata, mode: 'override', settingValue: value.data })
    return {
      status: 'ok',
      state: { mode: 'override', revision, value: value.data as SettingValue<K> },
    }
  })
}
