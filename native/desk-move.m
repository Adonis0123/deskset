// Moves an individual window directly to a managed Space using SkyLight's bridged WindowServer operation
// (ADR-0006; works with SIP enabled and without Accessibility permission on macOS 26/27).
// Reports `unsupported` cleanly when the private symbol or class is absent so deskset can fall back.
// Usage:
//   desk-move probe
//   desk-move move <windowId> <spaceId> [timeoutMs]
//   desk-move --daemon   (reads lines: `probe`, `move <wid> <sid> [timeoutMs]`, `quit`)
#import <Cocoa/Cocoa.h>
#import <dlfcn.h>
#import <mach-o/dyld.h>
#import <mach-o/loader.h>
#import <mach-o/nlist.h>
#import <objc/runtime.h>
#import <stdio.h>
#import <stdlib.h>
#import <string.h>
#import <time.h>
#import <unistd.h>

typedef int32_t CGSConnection;
extern CGSConnection _CGSDefaultConnection(void);
extern CFArrayRef CGSCopySpacesForWindows(CGSConnection cid, int32_t mask, CFArrayRef wids);

typedef int64_t (*SLSPerformAsyncFn)(id op);

// Category declaration lets ARC manage alloc/init ownership directly without raw objc_msgSend casts.
@interface NSObject (DesksetBridgedMoveOperation)
- (instancetype)initWithWindows:(NSArray *)windows spaceID:(uint64_t)spaceID;
@end

static const char *const SKYLIGHT_PATH =
    "/System/Library/PrivateFrameworks/SkyLight.framework/Versions/A/SkyLight";
static const char *const ASYNC_OP_SYMBOL =
    "__ZL54SLSPerformAsynchronousBridgedWindowManagementOperationP47SLSAsynchronousBridgedWindowManagementOperation";

static void *findLocalSymbol(const char *imagePath, const char *symName) {
  uint32_t count = _dyld_image_count();
  for (uint32_t i = 0; i < count; i++) {
    const char *name = _dyld_get_image_name(i);
    if (!name || strcmp(name, imagePath) != 0) continue;
    intptr_t slide = _dyld_get_image_vmaddr_slide(i);
    const struct mach_header_64 *header = (const struct mach_header_64 *)_dyld_get_image_header(i);
    const uint8_t *cur = (const uint8_t *)header + sizeof(*header);
    const struct segment_command_64 *linkedit = NULL;
    const struct symtab_command *symtab = NULL;
    for (uint32_t j = 0; j < header->ncmds; j++) {
      const struct load_command *lc = (const struct load_command *)cur;
      if (lc->cmd == LC_SEGMENT_64) {
        const struct segment_command_64 *seg = (const struct segment_command_64 *)lc;
        if (strncmp(seg->segname, SEG_LINKEDIT, 16) == 0) linkedit = seg;
      } else if (lc->cmd == LC_SYMTAB) {
        symtab = (const struct symtab_command *)lc;
      }
      cur += lc->cmdsize;
    }
    if (!linkedit || !symtab) return NULL;
    uintptr_t base = (uintptr_t)slide + (uintptr_t)linkedit->vmaddr - (uintptr_t)linkedit->fileoff;
    const char *strings = (const char *)(base + symtab->stroff);
    const struct nlist_64 *syms = (const struct nlist_64 *)(base + symtab->symoff);
    for (uint32_t k = 0; k < symtab->nsyms; k++) {
      if (syms[k].n_un.n_strx == 0) continue;
      // Skip debug STAB entries and undefined/non-section symbols so only defined code symbols match.
      if ((syms[k].n_type & N_STAB) != 0 || (syms[k].n_type & N_TYPE) != N_SECT) continue;
      if (strcmp(strings + syms[k].n_un.n_strx, symName) == 0) {
        return (void *)((uintptr_t)slide + (uintptr_t)syms[k].n_value);
      }
    }
  }
  return NULL;
}

static SLSPerformAsyncFn g_perform = NULL;
static Class g_moveClass = Nil;
static CGSConnection g_cid = 0;

static void initBridge(void) {
  dlopen(SKYLIGHT_PATH, RTLD_NOW);
  g_perform = (SLSPerformAsyncFn)findLocalSymbol(SKYLIGHT_PATH, ASYNC_OP_SYMBOL);
  g_moveClass = objc_getClass("SLSBridgedMoveWindowsToManagedSpaceOperation");
  if (g_moveClass && ![g_moveClass instancesRespondToSelector:@selector(initWithWindows:spaceID:)]) {
    g_moveClass = Nil;
  }
  g_cid = _CGSDefaultConnection();
}

static BOOL bridgeSupported(void) {
  return g_perform != NULL && g_moveClass != Nil;
}

static BOOL windowOnSpace(int32_t wid, uint64_t spaceId) {
  NSArray *wids = @[@(wid)];
  NSArray *spaces = CFBridgingRelease(CGSCopySpacesForWindows(g_cid, 7, (__bridge CFArrayRef)wids));
  if (!spaces) return NO;
  return [spaces containsObject:@(spaceId)];
}

static uint64_t nowMonotonicMs(void) {
  return clock_gettime_nsec_np(CLOCK_UPTIME_RAW) / 1000000ULL;
}

static void handleMove(int32_t wid, uint64_t spaceId, int timeoutMs) {
  if (!bridgeSupported()) {
    puts("{\"ok\":false,\"reason\":\"unsupported\"}");
    fflush(stdout);
    return;
  }
  if (wid <= 0 || spaceId == 0) {
    puts("{\"ok\":false,\"reason\":\"bad-args\"}");
    fflush(stdout);
    return;
  }
  if (windowOnSpace(wid, spaceId)) {
    puts("{\"ok\":true}");
    fflush(stdout);
    return;
  }
  id op = [[g_moveClass alloc] initWithWindows:@[@(wid)] spaceID:spaceId];
  if (!op) {
    puts("{\"ok\":false,\"reason\":\"unsupported\"}");
    fflush(stdout);
    return;
  }
  (void)g_perform(op);
  uint64_t limit = (uint64_t)(timeoutMs > 0 ? timeoutMs : 1000);
  uint64_t deadline = nowMonotonicMs() + limit;
  for (;;) {
    if (windowOnSpace(wid, spaceId)) {
      puts("{\"ok\":true}");
      fflush(stdout);
      return;
    }
    if (nowMonotonicMs() >= deadline) break;
    usleep(2000);
  }
  puts("{\"ok\":false,\"reason\":\"timeout\"}");
  fflush(stdout);
}

static void handleCommand(const char *line) {
  if (strncmp(line, "probe", 5) == 0) {
    printf("{\"supported\":%s}\n", bridgeSupported() ? "true" : "false");
    fflush(stdout);
    return;
  }
  if (strncmp(line, "move ", 5) == 0) {
    long long wid = 0;
    unsigned long long sid = 0;
    int timeoutMs = 1000;
    int n = sscanf(line + 5, "%lld %llu %d", &wid, &sid, &timeoutMs);
    if (n < 2) {
      puts("{\"ok\":false,\"reason\":\"bad-args\"}");
      fflush(stdout);
      return;
    }
    handleMove((int32_t)wid, (uint64_t)sid, timeoutMs);
    return;
  }
  puts("{\"ok\":false,\"reason\":\"bad-command\"}");
  fflush(stdout);
}

int main(int argc, char **argv) {
  @autoreleasepool {
    initBridge();
    if (argc >= 2 && strcmp(argv[1], "--daemon") == 0) {
      char buf[512];
      while (fgets(buf, sizeof(buf), stdin) != NULL) {
        size_t len = strlen(buf);
        while (len > 0 && (buf[len - 1] == '\n' || buf[len - 1] == '\r')) buf[--len] = '\0';
        if (strcmp(buf, "quit") == 0) break;
        @autoreleasepool {
          handleCommand(buf);
        }
      }
      return 0;
    }
    if (argc >= 2 && strcmp(argv[1], "probe") == 0) {
      printf("{\"supported\":%s}\n", bridgeSupported() ? "true" : "false");
      return 0;
    }
    if (argc >= 4 && strcmp(argv[1], "move") == 0) {
      int32_t wid = (int32_t)strtol(argv[2], NULL, 10);
      uint64_t sid = strtoull(argv[3], NULL, 10);
      int timeoutMs = argc >= 5 ? atoi(argv[4]) : 1000;
      handleMove(wid, sid, timeoutMs);
      return 0;
    }
    puts("{\"ok\":false,\"reason\":\"bad-args\"}");
    return 2;
  }
}
