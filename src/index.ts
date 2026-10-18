// Library entry (package.json `exports`): what a Portal needs to mount the deskset Panel in its own server.
// See sideby ADR-0006 for the contract; the option and theme types match sideby's.
export {
  type ApplyResponse,
  createPanelHandler,
  type FixResponse,
  type PanelAsk,
  type PanelHandler,
  type PanelHandlerOptions,
  type PanelState,
  type SnapshotResponse,
} from './panel/handler.ts'
export type { PanelTheme, PanelThemeTokens } from './panel/theme.ts'
export { createRuntime, type Runtime, type RuntimeDeps } from './runtime.ts'
