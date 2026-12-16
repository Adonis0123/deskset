# ADR 0007 — One repository, built-in plugins and private configuration

Date 2026-12-16 · Accepted · Amends ADR-0004 and ADR-0006

[Component and data flow snapshot](../architecture/2026-12-16-plugins.md)

## Context

A clean checkout must run without the maintainer's Portal, browser profiles or local directories.
Restoring a layout can switch Desktops, start apps and change Dock assignments. Loading executable
plugins from a checkout or from a downloaded layout would give that data control over the desk.

## Decision

Keep one package and a fixed registry of built-in plugins. Only the registry names code to load.
The CLI and the embedded Panel use the same runtime. Reading the desk, matching windows, previewing
changes and enforcing safety rules stay in the core. Plugins supply optional operations. A disabled
provider must not be probed. Direct moves can fall back to switching, but disabling automation must
never fall back to another way of moving windows.

Resolve preferences in the user's configuration directory independently of layout overrides. Store
only validated boolean choices and an optional local Panel port in a versioned JSON file. Start with the existing behavior when the
file is absent. Keep a child's preference when disabling its parent. Do not write on read or change
system settings when toggling a plugin. Use owner-only atomic writes for private files.

For new users the OS assigns the standalone Panel a loopback port. A private `panelPort` or explicit
`--port` retains stable links and server reuse. No host addresses come from the configuration.
The Portal declaration delegates the working directory to the engine. Hosts can supply their own
local override. Both the host's explicit request and the user's permission are required for the AI
bridge. Keep the origin, token, host, CSP and read-only checks in the host-facing adapter.

## Consequences

A new plugin needs a reviewed registry entry, integration at a capability boundary and a test with
the plugin off. No plugin discovery walks the working tree. No background watcher or second repository
is required. The package includes only public code, declarations, native helpers and documentation.
Existing layouts do not need a migration. Updating an installed hotkey still requires the normal
install preview and confirmation. Removing managed files remains an explicit uninstall operation.
