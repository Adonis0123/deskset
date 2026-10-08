-- deskset's Hammerspoon side (ADR-0001). The CLI calls these through `hs -c`; each call returns at once.
-- Work that makes macOS switch Desktops runs on the next run-loop turn, so `hs -c` never waits on an animation
-- (a blocking call there hangs the IPC). Reading the desk is not done here: on macOS 27 Hammerspoon cannot see
-- windows on other Desktops, so the CLI reads them with native/desk-read.swift.
local M = { version = 1 }

local home, restoreTimer

local function screenFor(uuid)
  for _, s in ipairs(hs.screen.allScreens()) do
    if s:getUUID() == uuid then return s end
  end
end

-- Ctrl+←/→ switches the Desktop of the Display under the mouse. The mouse goes back where it was shortly after
-- the last move, so several steps in a row return it once.
local function pointAt(screen)
  if not home then home = hs.mouse.absolutePosition() end
  local f = screen:fullFrame()
  hs.mouse.absolutePosition({ x = f.x + f.w / 2, y = f.y + f.h / 2 })
  if restoreTimer then restoreTimer:stop() end
  restoreTimer = hs.timer.doAfter(0.8, function()
    if home then hs.mouse.absolutePosition(home) end
    home, restoreTimer = nil, nil
  end)
end

-- Synthetic arrow keys need the fn flag, which real arrow keys carry; without it Mission Control ignores them.
local function pressCtrlArrow(direction)
  hs.eventtap.event.newKeyEvent({ "ctrl", "fn" }, direction, true):post()
  hs.timer.usleep(20000)
  hs.eventtap.event.newKeyEvent({ "ctrl", "fn" }, direction, false):post()
end

function M.focusDisplay(uuid)
  local s = screenFor(uuid)
  if not s then return "no-display" end
  hs.timer.doAfter(0, function() pointAt(s) end)
  return "ok"
end

function M.step(uuid, direction)
  if direction ~= "left" and direction ~= "right" then return "bad-direction" end
  local s = screenFor(uuid)
  if not s then return "no-display" end
  hs.timer.doAfter(0, function()
    pointAt(s)
    pressCtrlArrow(direction)
  end)
  return "ok"
end

-- Only windows on the current Desktops are visible to Accessibility, which is where Apply just opened them.
function M.maximize(id)
  local w = hs.window.get(id)
  if not w then return "no-window" end
  w:maximize(0)
  return "ok"
end

function M.notify(title, body)
  hs.notify.new({ title = title, informativeText = body, withdrawAfter = 8 }):send()
  return "ok"
end

function M.accessibility()
  return hs.accessibilityState() and "yes" or "no"
end

-- Called from the init.lua `deskset install` writes. `opts.node` and `opts.cli` are absolute paths recorded at
-- install time; Hammerspoon's own PATH is too short to find them.
function M.start(opts)
  M.opts = opts
  if not hs.autoLaunch() then hs.autoLaunch(true) end
  if M.hotkey then M.hotkey:delete() end
  M.hotkey = hs.hotkey.bind(opts.hotkey.mods, opts.hotkey.key, M.apply)
end

function M.apply()
  if M.task and M.task:isRunning() then
    M.notify("deskset", "Apply is already running")
    return
  end
  M.task = hs.task.new(M.opts.node, function(code, _, stderr)
    if code ~= 0 and code ~= 1 then
      M.notify("deskset apply failed", (stderr or ""):sub(1, 200))
    end
  end, { M.opts.cli, "apply" })
  M.task:start()
end

return M
