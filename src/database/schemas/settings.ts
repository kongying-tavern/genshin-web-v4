import * as z from 'zod'
import { messages } from '../../locales'

const themeValue = z.enum(['light', 'dark', 'auto'])
const localeValue = z.enum(Object.keys(messages) as (keyof typeof messages)[])
const brandColorValue = z
  .strictObject({
    l: z.number().min(0).max(1),
    c: z.number().min(0).max(0.4),
    h: z.number().min(0).lt(360),
  })
  .readonly()

/** Each step validates its input with the source version's schema before converting it. */
export interface SettingMigration {
  schema: z.ZodType
  migrate: (value: unknown) => unknown
}

function defineSetting<S extends z.ZodType>(
  schema: S,
  defaultValue: z.output<S>,
  schemaVersion = 1,
  migrations: Readonly<Partial<Record<number, SettingMigration>>> = {},
) {
  return { schema, defaultValue, schemaVersion, migrations }
}

export const settingRegistry = {
  'app.theme': defineSetting(themeValue, 'auto'),
  'app.locale': defineSetting(localeValue, 'zh-CN'),
  'app.brandColor': defineSetting(brandColorValue, Object.freeze({ l: 0.6, c: 0.1, h: 48 })),
  'map.showTile': defineSetting(z.boolean(), true),
  'map.showLayout': defineSetting(z.boolean(), false),
  'map.showTileIndex': defineSetting(z.boolean(), false),
  'map.showBounds': defineSetting(z.boolean(), false),
}

export type SettingKey = keyof typeof settingRegistry
export type SettingValue<K extends SettingKey> = z.output<(typeof settingRegistry)[K]['schema']>
export const settingKeys = Object.keys(settingRegistry) as SettingKey[]

export const ownerIdSchema = z.union([z.literal('device'), z.int().nonnegative()])
export type OwnerId = z.output<typeof ownerIdSchema>

export const settingHeaderSchema = z.object({
  schemaVersion: z.int().positive(),
  revision: z.int().positive(),
})
const metadata = {
  ...settingHeaderSchema.shape,
  ownerId: ownerIdSchema,
  settingKey: z.string().min(1),
  updatedAt: z.int().nonnegative(),
}

export const settingRowSchema = z.discriminatedUnion('mode', [
  z.strictObject({ ...metadata, mode: z.literal('override'), settingValue: z.unknown() }),
  z.strictObject({ ...metadata, mode: z.literal('inherit') }),
])
export type SettingRow = z.output<typeof settingRowSchema>
