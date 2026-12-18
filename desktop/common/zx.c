/* Zurbax desktop: shared helpers (see zx.h). */
#include "zx.h"

#include <errno.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

/* ------------------------------------------------------------ sway IPC */

static const char IPC_MAGIC[6] = { 'i', '3', '-', 'i', 'p', 'c' };

static char *socket_path(void)
{
	const char *env = g_getenv("SWAYSOCK");
	if (env && *env)
		return g_strdup(env);
	char *out = NULL;
	if (g_spawn_command_line_sync("sway --get-socketpath", &out, NULL, NULL, NULL) && out)
		return g_strstrip(out);
	g_free(out);
	return NULL;
}

static int ipc_connect(void)
{
	g_autofree char *path = socket_path();
	if (!path)
		return -1;
	int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
	if (fd < 0)
		return -1;
	struct sockaddr_un addr = { .sun_family = AF_UNIX };
	g_strlcpy(addr.sun_path, path, sizeof addr.sun_path);
	if (connect(fd, (struct sockaddr *)&addr, sizeof addr) < 0) {
		close(fd);
		return -1;
	}
	return fd;
}

static gboolean write_all(int fd, const void *buf, size_t len)
{
	const char *p = buf;
	while (len) {
		ssize_t n = write(fd, p, len);
		if (n < 0 && errno == EINTR)
			continue;
		if (n <= 0)
			return FALSE;
		p += n;
		len -= (size_t)n;
	}
	return TRUE;
}

static gboolean read_all(int fd, void *buf, size_t len)
{
	char *p = buf;
	while (len) {
		ssize_t n = read(fd, p, len);
		if (n < 0 && errno == EINTR)
			continue;
		if (n <= 0)
			return FALSE;
		p += n;
		len -= (size_t)n;
	}
	return TRUE;
}

static gboolean ipc_send(int fd, guint32 type, const char *payload)
{
	guint32 len = payload ? (guint32)strlen(payload) : 0;
	char header[14];
	memcpy(header, IPC_MAGIC, 6);
	memcpy(header + 6, &len, 4);
	memcpy(header + 10, &type, 4);
	return write_all(fd, header, sizeof header) && (len == 0 || write_all(fd, payload, len));
}

/* Reads one message; returns its payload (g_free it) and type. */
static char *ipc_read(int fd, guint32 *type, gsize *len)
{
	char header[14];
	if (!read_all(fd, header, sizeof header) || memcmp(header, IPC_MAGIC, 6) != 0)
		return NULL;
	guint32 n, t;
	memcpy(&n, header + 6, 4);
	memcpy(&t, header + 10, 4);
	if (n > 64 * 1024 * 1024)
		return NULL;
	char *buf = g_malloc(n + 1);
	if (n && !read_all(fd, buf, n)) {
		g_free(buf);
		return NULL;
	}
	buf[n] = '\0';
	if (type)
		*type = t;
	if (len)
		*len = n;
	return buf;
}

char *zx_sway_request(guint32 type, const char *payload, gsize *len)
{
	int fd = ipc_connect();
	if (fd < 0)
		return NULL;
	char *reply = NULL;
	if (ipc_send(fd, type, payload))
		reply = ipc_read(fd, NULL, len);
	close(fd);
	return reply;
}

gboolean zx_sway_command(const char *command)
{
	gsize len = 0;
	g_autofree char *reply = zx_sway_request(ZX_IPC_COMMAND, command, &len);
	return reply && strstr(reply, "\"success\": true") != NULL;
}

typedef struct {
	char *events;
	ZxSwayEventFn fn;
	gpointer data;
} Subscription;

typedef struct {
	Subscription *sub;
	guint32 type;
	char *json;
} Event;

static gboolean dispatch_event(gpointer p)
{
	Event *ev = p;
	ev->sub->fn(ev->type, ev->json, ev->sub->data);
	g_free(ev->json);
	g_free(ev);
	return G_SOURCE_REMOVE;
}

static gpointer event_thread(gpointer p)
{
	Subscription *sub = p;
	for (;;) {
		int fd = ipc_connect();
		if (fd >= 0 && ipc_send(fd, ZX_IPC_SUBSCRIBE, sub->events)) {
			g_free(ipc_read(fd, NULL, NULL)); /* {"success": true} */
			/* a first event so the UI fills in at once */
			Event *hello = g_new0(Event, 1);
			hello->sub = sub;
			hello->type = ZX_EVENT_WORKSPACE;
			hello->json = g_strdup("{\"change\": \"init\"}");
			g_idle_add(dispatch_event, hello);
			guint32 type;
			char *json;
			while ((json = ipc_read(fd, &type, NULL))) {
				Event *ev = g_new0(Event, 1);
				ev->sub = sub;
				ev->type = type;
				ev->json = json;
				g_idle_add(dispatch_event, ev);
			}
		}
		if (fd >= 0)
			close(fd);
		g_usleep(1000 * 1000); /* sway restarting: try again */
	}
	return NULL;
}

void zx_sway_subscribe(const char *events_json, ZxSwayEventFn fn, gpointer data)
{
	Subscription *sub = g_new0(Subscription, 1);
	sub->events = g_strdup(events_json);
	sub->fn = fn;
	sub->data = data;
	g_thread_unref(g_thread_new("zx-sway-events", event_thread, sub));
}

/* --------------------------------------------------------------- theme */

static GtkCssProvider *theme_provider;

char *zx_config_path(const char *name)
{
	return g_build_filename(g_get_user_config_dir(), "zurbax", name, NULL);
}

static char *theme_file(void)
{
	g_autofree char *user = zx_config_path("current/gtk.css");
	if (g_file_test(user, G_FILE_TEST_EXISTS))
		return g_steal_pointer(&user);
	return g_strdup(ZX_DATADIR "/current/gtk.css");
}

static void theme_load(void)
{
	g_autofree char *path = theme_file();
	g_autoptr(GFile) file = g_file_new_for_path(path);
	gtk_css_provider_load_from_file(theme_provider, file);
}

static void theme_changed(GFileMonitor *m, GFile *f, GFile *other, GFileMonitorEvent event, gpointer data)
{
	(void)m; (void)f; (void)other; (void)data;
	if (event == G_FILE_MONITOR_EVENT_CHANGES_DONE_HINT || event == G_FILE_MONITOR_EVENT_CREATED ||
	    event == G_FILE_MONITOR_EVENT_MOVED_IN || event == G_FILE_MONITOR_EVENT_RENAMED)
		theme_load();
}

void zx_theme_init(void)
{
	g_object_set(gtk_settings_get_default(), "gtk-application-prefer-dark-theme", TRUE, NULL);
	theme_provider = gtk_css_provider_new();
	theme_load();
	gtk_style_context_add_provider_for_display(gdk_display_get_default(), GTK_STYLE_PROVIDER(theme_provider),
						   GTK_STYLE_PROVIDER_PRIORITY_USER);
	/* zurbax-theme rewrites ~/.config/zurbax/current/: follow it */
	g_autofree char *dir = zx_config_path("current");
	g_mkdir_with_parents(dir, 0755);
	g_autoptr(GFile) d = g_file_new_for_path(dir);
	GFileMonitor *mon = g_file_monitor_directory(d, G_FILE_MONITOR_WATCH_MOVES, NULL, NULL);
	if (mon)
		g_signal_connect(mon, "changed", G_CALLBACK(theme_changed), NULL); /* kept for the app's life */
}

/* --------------------------------------------------------------- spawn */

void zx_spawn(const char *command_line)
{
	const char *argv[] = { "/bin/sh", "-c", command_line, NULL };
	g_autoptr(GError) err = NULL;
	if (!g_spawn_async(g_get_home_dir(), (char **)argv, NULL, G_SPAWN_DEFAULT, NULL, NULL, NULL, &err))
		g_printerr("zurbax: can't start \"%s\": %s\n", command_line, err->message);
}

void zx_spawn_in_terminal(const char *title, const char *command_line)
{
	g_autofree char *q_title = g_shell_quote(title ? title : "Terminal");
	g_autofree char *q_cmd = g_shell_quote(command_line);
	g_autofree char *line = g_strdup_printf("foot --title %s sh -c %s", q_title, q_cmd);
	zx_spawn(line);
}
