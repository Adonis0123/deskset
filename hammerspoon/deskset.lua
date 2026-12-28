-- deskset's Hammerspoon side (ADR-0001). The CLI calls these through `hs -c`; each call returns at once.
-- Work that makes macOS switch Desktops runs on the next run-loop turn, so `hs -c` never waits on an animation
-- (a blocking call there hangs the IPC). Reading the desk is not done here: on macOS 27 Hammerspoon cannot see
-- windows on other Desktops, so the CLI reads them with native/desk-read.swift.
local M = { version = 5 }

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

-- The window `id`, asking only the app that owns it. hs.window.get asks every running app in turn: about 50 ms, and
-- with one app busy starting up it takes over a second and can miss a window that is on screen (ADR-0009).
-- Only windows on the current Desktops are visible to Accessibility, which is where Apply just opened them.
local function windowFor(id)
  for _, info in ipairs(hs.window.list(true) or {}) do
    if info.kCGWindowNumber == id then
      local app = hs.application.applicationForPID(info.kCGWindowOwnerPID)
      for _, w in ipairs(app and app:allWindows() or {}) do
        if w:id() == id then return w end
      end
      return nil
    end
  end
end

function M.maximize(id)
  local w = windowFor(id)
  if not w then return "no-window" end
  w:maximize(0)
  return "ok"
end

-- Polls `get` every 25 ms for up to `ms`; its first non-nil result, or nil.
local function waitFor(ms, get)
  for _ = 1, math.ceil(ms / 25) do
    local v = get()
    if v ~= nil then return v end
    hs.timer.usleep(25000)
  end
end

local function children(e) return (e and e:attributeValue("AXChildren")) or {} end

-- The Dock item of the app at `path`, matched by its AXURL so the app's name and the system language do not matter.
local function dockItem(path)
  local dock = hs.application.find("com.apple.dock")
  if not dock then return nil end
  for _, list in ipairs(children(hs.axuielement.applicationElement(dock))) do
    for _, item in ipairs(children(list)) do
      local url = item:attributeValue("AXURL")
      local s = type(url) == "table" and url.url or url
      if type(s) == "string" then
        s = s:gsub("^file://", ""):gsub("%%(%x%x)", function(h) return string.char(tonumber(h, 16)) end):gsub("/$", "")
        if s == path then return item end
      end
    end
  end
end

-- Assigns an app to a Desktop in its Dock menu, Options > Assign To (ADR-0002). `n` is the Display's number in
-- Mission Control order (1-based) and `displays` how many there are; `n` 0 chooses None. Options is the last item
-- with a submenu: an app's own Dock items (ChatGPT's "More") come before it, Show All Windows, Hide and Quit after.
-- The section is found by position: after the last separator of the Options submenu come the header, All
-- Desktops, one item per Display ("This Desktop" with one Display) and None. Assigning needs None checked first:
-- otherwise the app has an assignment of the person's own, which clearing it later would erase.
function M.assign(bundleId, n, displays)
  local path = hs.application.pathForBundleID(bundleId)
  if not path or path == "" then return "no-app" end
  local item = dockItem(path)
  if not item then return "no-dock-item" end
  item:performAction("AXShowMenu")
  local menu = waitFor(1000, function() return children(item)[1] end)
  if not menu then return "no-menu" end
  local function give(reason)
    menu:performAction("AXCancel")
    return reason
  end
  local options
  for _, c in ipairs(children(menu)) do
    if #children(c) > 0 then options = c end
  end
  if not options then return give("no-options") end
  options:performAction("AXPress")
  local items = waitFor(1000, function()
    local sub = children(options)[1]
    local list = children(sub)
    return #list > 0 and list or nil
  end)
  if not items then return give("no-options") end
  local start = 0
  for i, c in ipairs(items) do
    if (c:attributeValue("AXTitle") or "") == "" and c:attributeValue("AXEnabled") == false then start = i end
  end
  local section = {}
  for i = start + 1, #items do table.insert(section, items[i]) end
  local expected = displays == 1 and 4 or 3 + displays
  if #section ~= expected then return give("menu-shape") end
  local none = section[#section]
  if n == 0 then
    if not none:performAction("AXPress") then return give("clear-failed") end
    return "ok"
  end
  local mark = none:attributeValue("AXMenuItemMarkChar")
  if mark == nil or mark == "" then return give("assigned") end
  if n < 1 or n > displays then return give("bad-display") end
  if not section[2 + n]:performAction("AXPress") then return give("assign-failed") end
  return "ok"
end

-- Mission Control's group for one Display in WindowManager's Accessibility tree (macOS 27), matched by frame.
local function missionControlGroup(screen)
  local wm = hs.application.find("com.apple.WindowManager")
  if not wm then return nil end
  local f = screen:fullFrame()
  for _, g in ipairs(children(hs.axuielement.applicationElement(wm))) do
    local fr = g:attributeValue("AXFrame")
    if fr and math.abs(fr.x - f.x) < 1 and math.abs(fr.y - f.y) < 1 then return g end
  end
end

-- Adds or removes one or more Desktops in Mission Control's Spaces Bar (ADR-0003, ADR-0006). The CLI opens Mission
-- Control first and closes it after. `op` "add" presses the + button `batch` times (default 1); "remove" removes
-- `batch` trailing Desktops starting from `index` down to `index - batch + 1` of `count`, refusing when the bar
-- lists another number of Spaces (a full-screen app has its own). The Desktop list appears only while the mouse is
-- over the top of the Display, so the mouse goes there and back.
function M.spacesBar(uuid, op, index, count, batch)
  local n = tonumber(batch) or 1
  if n < 1 then return "ok" end
  local s = screenFor(uuid)
  if not s then return "no-display" end
  local f = s:fullFrame()
  local back = hs.mouse.absolutePosition()
  local function find()
    local bar
    for _, c in ipairs(children(missionControlGroup(s))) do
      if c:attributeValue("AXIdentifier") == "mc.spaces" then bar = c end
    end
    if not bar then return nil end
    local list, add
    for _, c in ipairs(children(bar)) do
      if c:attributeValue("AXRole") == "AXList" then list = c end
      if c:attributeValue("AXIdentifier") == "mc.spaces.add" then add = c end
    end
    if op == "add" and add then return { add = add } end
    if op == "remove" and list then return { list = list } end
  end
  local i = 0
  local found = waitFor(3000, function()
    i = i + 1
    hs.eventtap.event.newMouseEvent(hs.eventtap.event.types.mouseMoved, { x = f.x + f.w / 2 + i % 3, y = f.y + 8 }):post()
    return find()
  end)
  local function done(answer)
    hs.mouse.absolutePosition(back)
    return answer
  end
  if not found then return done("no-spaces-bar") end
  if op == "add" then
    for k = 1, n do
      if k > 1 then hs.timer.usleep(120000) end
      if not found.add:performAction("AXPress") then return done("add-failed") end
    end
    return done("ok")
  end
  local buttons = children(found.list)
  if #buttons ~= count then return done("spaces-differ") end
  if index < n or index > #buttons then return done("bad-index") end
  for k = 0, n - 1 do
    if k > 0 then
      -- A slow or rejected removal must never turn the next click into a removal at the wrong index.
      buttons = waitFor(750, function()
        local refreshed = find()
        local remaining = refreshed and children(refreshed.list) or {}
        if #remaining == count - k then return remaining end
      end)
      if not buttons then return done("spaces-differ") end
    end
    local b = buttons[index - k]
    if not b then return done("bad-index") end
    if not b:performAction("AXRemoveDesktop") then return done("remove-failed") end
  end
  return done("ok")
end

-- Closes Mission Control with Escape, only when it is open: otherwise Escape would reach the frontmost app.
function M.closeMissionControl()
  local wm = hs.application.find("com.apple.WindowManager")
  if wm and #children(hs.axuielement.applicationElement(wm)) > 0 then
    hs.eventtap.event.newKeyEvent({}, "escape", true):post()
    hs.eventtap.event.newKeyEvent({}, "escape", false):post()
  end
  return "ok"
end

-- Moves a window Apply just opened to the Desktop the Display `uuid` shows now. The window must be on a Desktop
-- shown now (Accessibility sees no other), which is where a browser puts a new window on the wrong Display.
function M.toScreen(id, uuid)
  local w = windowFor(id)
  if not w then return "no-window" end
  local s = screenFor(uuid)
  if not s then return "no-display" end
  w:moveToScreen(s, true, false, 0)
  return "ok"
end

-- After a Dock assignment the app can still report coordinates on the old Display. Keep its window size even
-- when it is larger than the destination, leaving the title bar accessible.
function M.position(id, uuid)
  local w = windowFor(id)
  if not w then return "no-window" end
  local s = screenFor(uuid)
  if not s then return "no-display" end
  local f, bounds = w:frame(), s:frame()
  w:setTopLeft({
    x = math.max(bounds.x, math.min(f.x, bounds.x + bounds.w - f.w)),
    y = math.max(bounds.y, math.min(f.y, bounds.y + bounds.h - f.h)),
  })
  return "ok"
end

-- Only for a newly opened window on a single-Placement Desktop.
function M.fit(id, uuid)
  local w = windowFor(id)
  if not w then return "no-window" end
  local s = screenFor(uuid)
  if not s then return "no-display" end
  w:setFrame(s:frame(), 0)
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
function M.start(opts, reloading)
  M.opts = opts
  if not reloading and opts.atLogin ~= false and not hs.autoLaunch() then hs.autoLaunch(true) end
  if M.hotkey then M.hotkey:delete() end
  M.hotkey = opts.hotkey and hs.hotkey.bind(opts.hotkey.mods, opts.hotkey.key, M.apply) or nil
end

-- What the hotkey notifies after `deskset apply --json` exits, or nil for nothing. Apply posts its own summary
-- notification once it has run, also when it exits 1 because a window timed out or failed; its stdout is then the
-- result (`{ "result": ... }`), and a second notification would repeat it. Everything that stops Apply before it
-- runs (no or invalid layout, the desk could not be read, another Apply holds the lock) exits non-zero with the
-- `{ "error": ... }` envelope on stdout and no notification, so that error is shown. Output that is not JSON at all
-- (Node too old, a crash) falls back to the first meaningful line of stderr.
function M.applyFailure(code, stdout, stderr)
  if code == 0 then return nil end
  local ok, out = pcall(hs.json.decode, stdout or "")
  if ok and type(out) == "table" then
    if type(out.error) == "string" then return out.error end
    if out.result ~= nil then return nil end
  end
  local first
  for raw in (stderr or ""):gmatch("[^\r\n]+") do
    local line = raw:gsub("^%s+", ""):gsub("%s+$", "")
    -- Skip blank lines and the source excerpt Node prints above an uncaught error.
    if line ~= "" and line ~= "^" and not line:match("^file://") and not line:match("^node:") then
      if line:match("^deskset") or line:match("^%w*Error[:%s]") then return line end
      first = first or line
    end
  end
  return first or ("deskset apply exited with code " .. tostring(code))
end

function M.apply()
  if M.task and M.task:isRunning() then
    M.notify("deskset", "Apply is already running")
    return
  end
  M.task = hs.task.new(M.opts.node, function(code, stdout, stderr)
    local failure = M.applyFailure(code, stdout, stderr)
    if failure then M.notify("deskset apply failed", failure:sub(1, 200)) end
  end, { M.opts.cli, "apply", "--hotkey", "--json" })
  if M.opts.env then
    local env = M.task:environment()
    for k, v in pairs(M.opts.env) do env[k] = v end
    if not M.task:setEnvironment(env) then
      M.notify("deskset", "Cannot use the configured directories. Check deskset install.")
      return
    end
  end
  M.task:start()
end

return M
