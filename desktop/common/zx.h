/* Zurbax desktop: shared helpers for the bar, the launcher and setup.
 *
 * Sway IPC (the window manager), the Zurbax theme (one GTK stylesheet that
 * zurbax-theme writes for the chosen colour theme) and process spawning. */
#pragma once
#include <gtk/gtk.h>

#define ZX_IPC_COMMAND        0
#define ZX_IPC_GET_WORKSPACES 1
#define ZX_IPC_SUBSCRIBE      2
#define ZX_IPC_GET_TREE       4
#define ZX_EVENT_WORKSPACE    0x80000000u
#define ZX_EVENT_WINDOW       0x80000003u

/* One request to sway; returns its JSON reply (g_free it) or NULL. */
char *zx_sway_request(guint32 type, const char *payload, gsize *len);
/* Runs a sway command ("workspace number 3"); TRUE when sway accepted it. */
gboolean zx_sway_command(const char *command);

typedef void (*ZxSwayEventFn)(guint32 type, const char *json, gpointer data);
/* Subscribes to sway events (JSON list, e.g. ["workspace","window"]); fn runs
 * on the main thread for each event. Reconnects if sway restarts. */
void zx_sway_subscribe(const char *events_json, ZxSwayEventFn fn, gpointer data);

/* Loads the Zurbax theme stylesheet and reloads it when the theme changes. */
void zx_theme_init(void);

/* Starts a shell command line, detached from us. */
void zx_spawn(const char *command_line);
/* Opens a command in the Zurbax terminal ("title" may be NULL). */
void zx_spawn_in_terminal(const char *title, const char *command_line);

/* $XDG_CONFIG_HOME/zurbax/<name> (g_free it). */
char *zx_config_path(const char *name);
