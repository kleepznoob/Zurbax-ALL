/* Zurbax desktop: the window manager, whichever runs (see zx.h).
 *
 * Wayfire (Zurbax's window system): its IPC socket ($WAYFIRE_SOCKET), each
 * message a 4-byte little-endian length and JSON; methods from its ipc-rules,
 * wm-actions and vswitch plugins. Sway (the fallback session): its i3-style
 * IPC, through zx_sway_request. */
#include "zx.h"

#include <errno.h>
#include <json-glib/json-glib.h>
#include <math.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

/* Wayfire's socket: $WAYFIRE_SOCKET, or where Wayfire puts it by default
 * ($XDG_RUNTIME_DIR/wayfire-$WAYLAND_DISPLAY-.socket) */
static const char *wf_socket(void)
{
	static char *path;
	if (path)
		return path;
	const char *env = g_getenv("WAYFIRE_SOCKET");
	if (env && *env)
		return path = g_strdup(env);
	const char *rt = g_getenv("XDG_RUNTIME_DIR"), *wd = g_getenv("WAYLAND_DISPLAY");
	if (rt && wd && *wd) {
		g_autofree char *guess = g_strdup_printf("%s/wayfire-%s-.socket", rt, wd);
		if (g_file_test(guess, G_FILE_TEST_EXISTS)) {
			g_setenv("WAYFIRE_SOCKET", guess, TRUE); /* for what we start */
			return path = g_steal_pointer(&guess);
		}
	}
	return NULL;
}

ZxWmKind zx_wm_kind(void)
{
	const char *wf = g_getenv("WAYFIRE_SOCKET"), *sw = g_getenv("SWAYSOCK");
	if (wf && *wf)
		return ZX_WM_WAYFIRE;
	if (sw && *sw) /* before the guess: a crashed Wayfire can leave its socket behind */
		return ZX_WM_SWAY;
	if (wf_socket())
		return ZX_WM_WAYFIRE;
	return ZX_WM_NONE;
}

static void window_free(ZxWindow *w)
{
	g_free(w->app_id);
	g_free(w->title);
	g_free(w->output);
	g_free(w);
}

static const char *str_member(JsonObject *o, const char *name)
{
	JsonNode *n = o ? json_object_get_member(o, name) : NULL;
	return n && JSON_NODE_HOLDS_VALUE(n) && json_node_get_value_type(n) == G_TYPE_STRING ? json_node_get_string(n) : NULL;
}

static gboolean bool_member(JsonObject *o, const char *name)
{
	JsonNode *n = o ? json_object_get_member(o, name) : NULL;
	return n && JSON_NODE_HOLDS_VALUE(n) && json_node_get_value_type(n) == G_TYPE_BOOLEAN && json_node_get_boolean(n);
}

static gint64 int_member(JsonObject *o, const char *name, gint64 def)
{
	JsonNode *n = o ? json_object_get_member(o, name) : NULL;
	if (!n || !JSON_NODE_HOLDS_VALUE(n))
		return def;
	GType t = json_node_get_value_type(n);
	if (t == G_TYPE_INT64)
		return json_node_get_int(n);
	if (t == G_TYPE_DOUBLE)
		return (gint64)json_node_get_double(n);
	return def;
}

/* ============================================================ Wayfire */

static int wf_connect(void)
{
	const char *path = wf_socket();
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

static gboolean wf_io(int fd, void *buf, size_t len, gboolean writing)
{
	char *p = buf;
	while (len) {
		ssize_t n = writing ? write(fd, p, len) : read(fd, p, len);
		if (n < 0 && errno == EINTR)
			continue;
		if (n <= 0)
			return FALSE;
		p += n;
		len -= (size_t)n;
	}
	return TRUE;
}

static gboolean wf_send(int fd, const char *method, const char *data_json)
{
	g_autofree char *msg = g_strdup_printf("{\"method\": \"%s\", \"data\": %s}", method, data_json ? data_json : "{}");
	guint32 len = GUINT32_TO_LE((guint32)strlen(msg));
	return wf_io(fd, &len, 4, TRUE) && wf_io(fd, msg, strlen(msg), TRUE);
}

static JsonNode *wf_read(int fd)
{
	guint32 len;
	if (!wf_io(fd, &len, 4, FALSE))
		return NULL;
	len = GUINT32_FROM_LE(len);
	if (len > 64u * 1024 * 1024)
		return NULL;
	g_autofree char *buf = g_malloc(len + 1);
	if (!wf_io(fd, buf, len, FALSE))
		return NULL;
	buf[len] = '\0';
	g_autoptr(JsonParser) p = json_parser_new();
	if (!json_parser_load_from_data(p, buf, len, NULL))
		return NULL;
	return json_node_copy(json_parser_get_root(p));
}

/* One request; the reply's JSON (json_node_unref it) or NULL. */
static JsonNode *wf_request(const char *method, const char *data_json)
{
	int fd = wf_connect();
	if (fd < 0)
		return NULL;
	JsonNode *reply = wf_send(fd, method, data_json) ? wf_read(fd) : NULL;
	close(fd);
	if (reply && JSON_NODE_HOLDS_OBJECT(reply) && json_object_has_member(json_node_get_object(reply), "error")) {
		g_printerr("zurbax: wayfire %s: %s\n", method, str_member(json_node_get_object(reply), "error"));
		json_node_unref(reply);
		return NULL;
	}
	return reply;
}

/* An app window: a mapped toplevel (panels, the dock and the like are not) */
static gboolean wf_is_app(JsonObject *v)
{
	const char *role = str_member(v, "role"), *type = str_member(v, "type");
	if (!bool_member(v, "mapped"))
		return FALSE;
	if (role && !g_str_equal(role, "toplevel"))
		return FALSE;
	return !type || g_str_equal(type, "toplevel");
}

static GPtrArray *wf_windows(void)
{
	GPtrArray *out = g_ptr_array_new_with_free_func((GDestroyNotify)window_free);
	JsonNode *r = wf_request("window-rules/list-views", NULL);
	if (r && JSON_NODE_HOLDS_ARRAY(r)) {
		JsonArray *a = json_node_get_array(r);
		for (guint i = 0; i < json_array_get_length(a); i++) {
			JsonObject *v = json_array_get_object_element(a, i);
			if (!v || !wf_is_app(v))
				continue;
			ZxWindow *w = g_new0(ZxWindow, 1);
			w->id = int_member(v, "id", -1);
			w->app_id = g_strdup(str_member(v, "app-id"));
			w->title = g_strdup(str_member(v, "title"));
			w->output = g_strdup(str_member(v, "output-name"));
			w->focused = bool_member(v, "activated") || bool_member(v, "focused");
			w->minimized = bool_member(v, "minimized");
			g_ptr_array_add(out, w);
		}
	}
	if (r)
		json_node_unref(r);
	return out;
}

static gboolean wf_focus(gint64 id)
{
	g_autofree char *d = g_strdup_printf("{\"view_id\": %" G_GINT64_FORMAT ", \"state\": false}", id);
	JsonNode *r = wf_request("wm-actions/set-minimized", d);
	if (r)
		json_node_unref(r);
	g_autofree char *f = g_strdup_printf("{\"id\": %" G_GINT64_FORMAT "}", id);
	r = wf_request("window-rules/focus-view", f);
	if (r)
		json_node_unref(r);
	return r != NULL;
}

static gboolean wf_close(gint64 id)
{
	g_autofree char *d = g_strdup_printf("{\"id\": %" G_GINT64_FORMAT "}", id);
	JsonNode *r = wf_request("window-rules/close-view", d);
	if (r)
		json_node_unref(r);
	return r != NULL;
}

/* the monitor's object from list-outputs (json_node_unref the returned list) */
static JsonObject *wf_output(const char *name, JsonNode **list)
{
	*list = wf_request("window-rules/list-outputs", NULL);
	if (!*list || !JSON_NODE_HOLDS_ARRAY(*list))
		return NULL;
	JsonArray *a = json_node_get_array(*list);
	for (guint i = 0; i < json_array_get_length(a); i++) {
		JsonObject *o = json_array_get_object_element(a, i);
		if (!name || !*name || g_strcmp0(str_member(o, "name"), name) == 0)
			return o;
	}
	return json_array_get_length(a) ? json_array_get_object_element(a, 0) : NULL;
}

static gboolean wf_spaces(const char *name, ZxSpaces *s)
{
	memset(s, 0, sizeof *s);
	JsonNode *list = NULL;
	JsonObject *o = wf_output(name, &list);
	JsonObject *ws = o && json_object_has_member(o, "workspace") ? json_object_get_object_member(o, "workspace") : NULL;
	if (!ws) {
		if (list)
			json_node_unref(list);
		return FALSE;
	}
	int gw = (int)int_member(ws, "grid_width", 1), gh = (int)int_member(ws, "grid_height", 1);
	int cx = (int)int_member(ws, "x", 0), cy = (int)int_member(ws, "y", 0);
	s->count = MIN(MAX(gw * gh, 1), ZX_MAX_SPACES);
	s->current = cy * gw + cx;
	JsonObject *og = json_object_has_member(o, "geometry") ? json_object_get_object_member(o, "geometry") : NULL;
	int ow = MAX((int)int_member(og, "width", 1), 1), oh = MAX((int)int_member(og, "height", 1), 1);
	const char *oname = str_member(o, "name");
	gint64 oid = int_member(o, "id", -1);
	/* which Spaces have windows: a window's position counts from the
	 * current Space, one monitor size per Space */
	JsonNode *views = wf_request("window-rules/list-views", NULL);
	if (views && JSON_NODE_HOLDS_ARRAY(views)) {
		JsonArray *a = json_node_get_array(views);
		for (guint i = 0; i < json_array_get_length(a); i++) {
			JsonObject *v = json_array_get_object_element(a, i);
			if (!v || !wf_is_app(v) || bool_member(v, "minimized"))
				continue;
			if (int_member(v, "output-id", oid) != oid && g_strcmp0(str_member(v, "output-name"), oname) != 0)
				continue;
			JsonObject *g = json_object_has_member(v, "geometry") ? json_object_get_object_member(v, "geometry") : NULL;
			if (!g)
				continue;
			double mx = int_member(g, "x", 0) + int_member(g, "width", 0) / 2.0;
			double my = int_member(g, "y", 0) + int_member(g, "height", 0) / 2.0;
			int wx = cx + (int)floor(mx / ow), wy = cy + (int)floor(my / oh);
			if (wx >= 0 && wx < gw && wy >= 0 && wy < gh && wy * gw + wx < ZX_MAX_SPACES)
				s->occupied[wy * gw + wx] = TRUE;
		}
	}
	if (views)
		json_node_unref(views);
	json_node_unref(list);
	return TRUE;
}

static gboolean wf_set_space(const char *name, int index)
{
	JsonNode *list = NULL;
	JsonObject *o = wf_output(name, &list);
	JsonObject *ws = o && json_object_has_member(o, "workspace") ? json_object_get_object_member(o, "workspace") : NULL;
	gboolean ok = FALSE;
	if (ws) {
		int gw = MAX((int)int_member(ws, "grid_width", 1), 1);
		g_autofree char *d = g_strdup_printf("{\"x\": %d, \"y\": %d, \"output-id\": %" G_GINT64_FORMAT "}",
						     index % gw, index / gw, int_member(o, "id", -1));
		JsonNode *r = wf_request("vswitch/set-workspace", d);
		ok = r != NULL;
		if (r)
			json_node_unref(r);
	}
	if (list)
		json_node_unref(list);
	return ok;
}

/* ============================================================== sway */

static void sway_collect(JsonObject *node, const char *output, GPtrArray *out)
{
	const char *type = str_member(node, "type");
	if (type && g_str_equal(type, "output"))
		output = str_member(node, "name");
	if (type && (g_str_equal(type, "con") || g_str_equal(type, "floating_con"))) {
		const char *app_id = str_member(node, "app_id");
		if (!app_id && json_object_has_member(node, "window_properties"))
			app_id = str_member(json_object_get_object_member(node, "window_properties"), "class");
		if (app_id) {
			ZxWindow *w = g_new0(ZxWindow, 1);
			w->id = int_member(node, "id", -1);
			w->app_id = g_strdup(app_id);
			w->title = g_strdup(str_member(node, "name"));
			w->output = g_strdup(output);
			w->focused = bool_member(node, "focused");
			w->minimized = output && g_str_equal(output, "__i3"); /* the scratchpad */
			g_ptr_array_add(out, w);
		}
	}
	const char *kids[] = { "nodes", "floating_nodes" };
	for (guint k = 0; k < 2; k++) {
		JsonArray *a = json_object_has_member(node, kids[k]) ? json_object_get_array_member(node, kids[k]) : NULL;
		for (guint i = 0; a && i < json_array_get_length(a); i++)
			sway_collect(json_array_get_object_element(a, i), output, out);
	}
}

static GPtrArray *sway_windows(void)
{
	GPtrArray *out = g_ptr_array_new_with_free_func((GDestroyNotify)window_free);
	gsize len = 0;
	g_autofree char *tree = zx_sway_request(ZX_IPC_GET_TREE, "", &len);
	if (tree) {
		g_autoptr(JsonParser) p = json_parser_new();
		if (json_parser_load_from_data(p, tree, (gssize)len, NULL) && JSON_NODE_HOLDS_OBJECT(json_parser_get_root(p)))
			sway_collect(json_node_get_object(json_parser_get_root(p)), NULL, out);
	}
	return out;
}

#define SWAY_SPACES 5 /* Spaces 1-5 always show; more while they exist */

static gboolean sway_spaces(const char *output, ZxSpaces *s)
{
	memset(s, 0, sizeof *s);
	s->count = SWAY_SPACES;
	s->current = -1;
	gsize len = 0;
	g_autofree char *json = zx_sway_request(ZX_IPC_GET_WORKSPACES, "", &len);
	if (!json)
		return FALSE;
	g_autoptr(JsonParser) p = json_parser_new();
	if (!json_parser_load_from_data(p, json, (gssize)len, NULL) || !JSON_NODE_HOLDS_ARRAY(json_parser_get_root(p)))
		return FALSE;
	JsonArray *a = json_node_get_array(json_parser_get_root(p));
	for (guint i = 0; i < json_array_get_length(a); i++) {
		JsonObject *o = json_array_get_object_element(a, i);
		int num = (int)int_member(o, "num", -1);
		if (num < 1 || num > ZX_MAX_SPACES)
			continue;
		gboolean here = !output || !*output || g_strcmp0(str_member(o, "output"), output) == 0;
		if (!here && num > SWAY_SPACES)
			continue;
		s->count = MAX(s->count, num);
		s->occupied[num - 1] = TRUE;
		if (here && bool_member(o, "focused"))
			s->current = num - 1;
		if (here && bool_member(o, "visible") && s->current < 0)
			s->current = num - 1;
		s->urgent[num - 1] = bool_member(o, "urgent");
	}
	return TRUE;
}

/* ============================================================ public */

GPtrArray *zx_wm_windows(void)
{
	switch (zx_wm_kind()) {
	case ZX_WM_WAYFIRE: return wf_windows();
	case ZX_WM_SWAY: return sway_windows();
	default: return g_ptr_array_new_with_free_func((GDestroyNotify)window_free);
	}
}

gboolean zx_wm_focus(gint64 id)
{
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		return wf_focus(id);
	g_autofree char *cmd = g_strdup_printf("[con_id=%" G_GINT64_FORMAT "] focus", id);
	return zx_sway_command(cmd);
}

gboolean zx_wm_close(gint64 id)
{
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		return wf_close(id);
	g_autofree char *cmd = g_strdup_printf("[con_id=%" G_GINT64_FORMAT "] kill", id);
	return zx_sway_command(cmd);
}

gboolean zx_wm_spaces(const char *output, ZxSpaces *out)
{
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		return wf_spaces(output, out);
	return sway_spaces(output, out);
}

gboolean zx_wm_set_space(const char *output, int index)
{
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		return wf_set_space(output, index);
	g_autofree char *cmd = g_strdup_printf("workspace number %d", index + 1);
	return zx_sway_command(cmd);
}

void zx_wm_exit(void)
{
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		zx_spawn("pkill -TERM -x wayfire");
	else
		zx_sway_command("exit");
}

/* ----------------------------------------------------------- changes */

typedef struct {
	ZxWmChangedFn fn;
	gpointer data;
	guint pending;
} Watch;

static gboolean watch_fire(gpointer p)
{
	Watch *w = p;
	w->pending = 0;
	w->fn(w->data);
	return G_SOURCE_REMOVE;
}

static gboolean watch_poke(gpointer p) /* on the main thread: one call per burst */
{
	Watch *w = p;
	if (!w->pending)
		w->pending = g_timeout_add(50, watch_fire, w);
	return G_SOURCE_REMOVE;
}

static gpointer wf_watch_thread(gpointer p)
{
	Watch *w = p;
	static const char *events = "{\"events\": [\"view-mapped\", \"view-unmapped\", \"view-focused\", \"view-title-changed\","
				    " \"view-app-id-changed\", \"view-minimized\", \"view-workspace-changed\", \"view-set-output\","
				    " \"view-geometry-changed\", \"wset-workspace-changed\", \"output-gain-focus\", \"output-added\","
				    " \"output-removed\"]}";
	for (;;) {
		int fd = wf_connect();
		if (fd >= 0 && wf_send(fd, "window-rules/events/watch", events)) {
			JsonNode *n = wf_read(fd); /* {"result": "ok"} */
			if (n)
				json_node_unref(n);
			g_idle_add(watch_poke, w);
			while ((n = wf_read(fd))) {
				json_node_unref(n);
				g_idle_add(watch_poke, w);
			}
		}
		if (fd >= 0)
			close(fd);
		g_usleep(1000 * 1000); /* Wayfire restarting: try again */
	}
	return NULL;
}

static void sway_changed(guint32 type, const char *json, gpointer data)
{
	(void)type; (void)json;
	watch_poke(data);
}

void zx_wm_watch(ZxWmChangedFn fn, gpointer data)
{
	Watch *w = g_new0(Watch, 1);
	w->fn = fn;
	w->data = data;
	if (zx_wm_kind() == ZX_WM_WAYFIRE)
		g_thread_unref(g_thread_new("zx-wayfire-events", wf_watch_thread, w));
	else if (zx_wm_kind() == ZX_WM_SWAY)
		zx_sway_subscribe("[\"workspace\",\"window\"]", sway_changed, w);
	else
		watch_poke(w);
}
