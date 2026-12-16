// Entry point for the automation plugin. Read-only desk access and the Panel are independent.
export { createDriver } from './driver.ts'
export { createHammerspoonProbe } from './hammerspoon.ts'
export { createInstallProbe, install, uninstall } from './install.ts'
