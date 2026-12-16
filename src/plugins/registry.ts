import { UserError } from '../core/errors.ts'

// These are the only entry points. A private preference can switch a capability off,
// never change where code is loaded from.
const catalog = {
  automation: { load: () => import('../macos/index.ts'), description: 'Restore layouts and use Hammerspoon' },
  'direct-move': {
    load: () => import('../macos/desk-move.ts'),
    parent: 'automation',
    description: 'Move windows directly before trying Desktop switches',
  },
  'desktop-sync': {
    parent: 'automation',
    description: 'Add missing Desktops and remove unused trailing ones',
  },
  'window-fit': { parent: 'automation', description: 'Fill a Desktop with its single newly opened window' },
  'browser-profiles': {
    load: () => import('../macos/browser-profiles.ts'),
    parent: 'automation',
    description: 'Read the last used Chrome or Edge profile',
  },
  notifications: { parent: 'automation', description: 'Send a notification after Apply' },
  hotkey: { parent: 'automation', description: 'Bind the Hammerspoon shortcut during install' },
  'at-login': {
    load: () => import('../core/at-login.ts'),
    parent: 'automation',
    description: 'Install and run the login restore',
  },
  'dock-settings': {
    load: () => import('../macos/dock-settings.ts'),
    parent: 'automation',
    description: 'Check and offer to fix Desktop reordering',
  },
  panel: { load: () => import('../panel/server.ts'), description: 'Serve the standalone or embedded Panel' },
  'app-icons': {
    load: () => import('../macos/app-icon.ts'),
    parent: 'panel',
    description: 'Extract application icons for the Panel',
  },
  'portal-ai': { parent: 'panel', description: 'Allow the AI bridge when requested by an embedding host' },
} as const

export type PluginId = keyof typeof catalog
type ProviderId = {
  [K in PluginId]: (typeof catalog)[K] extends { load: () => Promise<unknown> } ? K : never
}[PluginId]
export type Preferences = Partial<Record<PluginId, boolean>>

export function isPluginId(id: string): id is PluginId {
  return Object.hasOwn(catalog, id)
}

function parentOf(id: PluginId) {
  const entry = catalog[id]
  return 'parent' in entry ? entry.parent : undefined
}

export function createPlugins(preferences: Preferences = {}, panelPort?: number) {
  const configured = (id: PluginId) => preferences[id] ?? true
  const enabled = (id: PluginId): boolean => {
    const parent = parentOf(id)
    return configured(id) && (!parent || configured(parent))
  }
  const requirePlugin = (id: PluginId) => {
    const parent = parentOf(id)
    const missing = parent && !configured(parent) ? parent : id
    if (!configured(missing))
      throw new UserError(
        `The ${missing} plugin is disabled. Run \`deskset plugins enable ${missing}\` to enable it.`,
        { code: 'plugin-disabled' },
      )
  }
  return {
    enabled,
    panelPort,
    require: requirePlugin,
    load<K extends ProviderId>(id: K) {
      requirePlugin(id)
      return catalog[id].load() as ReturnType<(typeof catalog)[K]['load']>
    },
    list: () =>
      (Object.keys(catalog) as PluginId[]).map((id) => ({
        id,
        description: catalog[id].description,
        configured: configured(id),
        enabled: enabled(id),
        parent: parentOf(id),
      })),
  }
}

export type Plugins = ReturnType<typeof createPlugins>
