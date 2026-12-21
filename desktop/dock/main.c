/* zurbax-dock: a macOS-style dock on the left edge of each monitor.
 *
 * A floating rounded panel, centred on the left edge: Launchpad (every app,
 * full screen) at the top, then the kept apps, then apps that are open but
 * not kept, with their own icons, which grow under the pointer. A dot beside
 * an icon shows the app is open (red: the app in front). Click: bring the app forward (again: its next
 * window), or start it. Middle click: a new window. Right click: keep in /
 * remove from the dock. Kept apps are listed in ~/.config/zurbax/dock (one
 * desktop file name per line). */
#include "zx.h"
#include <gio/gdesktopappinfo.h>
#include <json-glib/json-glib.h>
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

typedef struct {
	char *id;       /* desktop file name, or a built-in name */
	char *name;
	char *icon;     /* fallback icon name, when there's no desktop file to take it from */
	char *command;  /* when there's no desktop file */
	GAppInfo *app;
	gboolean kept;
	GArray *windows; /* sway con ids */
	gboolean focused;
} Item;

/* The defaults, with an icon and a command of their own so they also work
 * (and look the same) when a desktop file is missing. */
static const struct { const char *id, *name, *icon, *command; } DEFAULTS[] = {
	{ "foot.desktop", "Terminal", "utilities-terminal-symbolic", "foot" },
	{ "firefox.desktop", "Firefox", "web-browser-symbolic", "firefox" },
	{ "code.desktop", "VS Code", "text-editor-symbolic", "code" },
	{ "org.gnome.Nautilus.desktop", "Files", "folder-symbolic", "nautilus --new-window" },
};

/* windows of these programs belong to other dock items, or none */
static const struct { const char *app_id, *title_prefix, *id; } MATCH[] = {
	{ "foot", "Claude Code", "zurbax-agent-claude.desktop" },
	{ "foot", "Codex", "zurbax-agent-codex.desktop" },
	{ "foot", "Gemini CLI", "zurbax-agent-gemini.desktop" },
	{ "foot", "opencode", "zurbax-agent-opencode.desktop" },
	{ "foot", "Ollama", "zurbax-agent-ollama.desktop" },
	{ "code-url-handler", NULL, "code.desktop" },
	{ "Code", NULL, "code.desktop" },
	{ "footclient", NULL, "foot.desktop" },
};

/* one app, several desktop file names (Fedora, Flathub and upstream differ):
 * the first is the name the dock keeps it under */
static const char *const SAME_APP[][4] = {
	{ "firefox.desktop", "org.mozilla.firefox.desktop", NULL },
	{ "code.desktop", "com.visualstudio.code.desktop", "visual-studio-code.desktop", NULL },
	{ "foot.desktop", "org.codeberg.dnkl.foot.desktop", NULL },
	{ "org.gnome.Nautilus.desktop", "nautilus.desktop", NULL },
};

static const char *const *same_app(const char *id)
{
	for (guint g = 0; g < G_N_ELEMENTS(SAME_APP); g++)
		for (int k = 0; SAME_APP[g][k]; k++)
			if (g_str_equal(SAME_APP[g][k], id))
				return SAME_APP[g];
	return NULL;
}

static const char *canonical(const char *id)
{
	const char *const *g = same_app(id);
	return g ? g[0] : id;
}

static GPtrArray *items;  /* Item*: kept first, in order, then open ones */
static GPtrArray *docks;  /* GtkBox* (the item column of each dock) */
static guint refresh_id;
static gint64 focused_con;

static void item_free(Item *it)
{
	g_free(it->id);
	g_free(it->name);
	g_free(it->icon);
	g_free(it->command);
	g_clear_object(&it->app);
	g_array_unref(it->windows);
	g_free(it);
}

static Item *item_new(const char *id, gboolean kept)
{
	Item *it = g_new0(Item, 1);
	id = canonical(id);
	it->id = g_strdup(id);
	it->kept = kept;
	it->windows = g_array_new(FALSE, FALSE, sizeof(gint64));
	for (guint i = 0; i < G_N_ELEMENTS(DEFAULTS); i++)
		if (g_str_equal(DEFAULTS[i].id, id)) {
			it->name = g_strdup(DEFAULTS[i].name);
			it->icon = g_strdup(DEFAULTS[i].icon);
			it->command = g_strdup(DEFAULTS[i].command);
		}
	GDesktopAppInfo *d = NULL;
	const char *const *g = same_app(id);
	for (int k = 0; g && g[k] && !d; k++)
		d = g_desktop_app_info_new(g[k]);
	if (!d && g_str_has_suffix(id, ".desktop"))
		d = g_desktop_app_info_new(id);
	if (!d && it->command) {
		/* whatever its file is called: the app that runs this program */
		g_autofree char *prog = g_strndup(it->command, strcspn(it->command, " "));
		GList *all = g_app_info_get_all();
		for (GList *l = all; l && !d; l = l->next) {
			const char *exe = g_app_info_get_executable(l->data);
			g_autofree char *base = exe ? g_path_get_basename(exe) : NULL;
			if (base && g_str_equal(base, prog) && G_IS_DESKTOP_APP_INFO(l->data))
				d = g_object_ref(l->data);
		}
		g_list_free_full(all, g_object_unref);
	}
	if (d) {
		it->app = G_APP_INFO(d);
		if (!it->name)
			it->name = g_strdup(g_app_info_get_name(it->app));
	}
	if (!it->name)
		it->name = g_strdup(id);
	return it;
}

static Item *find_item(const char *id)
{
	id = canonical(id);
	for (guint i = 0; i < items->len; i++) {
		Item *it = g_ptr_array_index(items, i);
		if (g_str_equal(it->id, id))
			return it;
	}
	return NULL;
}

/* ------------------------------------------------------------ kept apps */

static void load_kept(void)
{
	g_autofree char *path = zx_config_path("dock");
	g_autofree char *text = NULL;
	if (g_file_get_contents(path, &text, NULL, NULL)) {
		g_auto(GStrv) lines = g_strsplit(text, "\n", -1);
		for (int i = 0; lines[i]; i++) {
			char *l = g_strstrip(lines[i]);
			if (*l && *l != '#' && !find_item(l))
				g_ptr_array_add(items, item_new(l, TRUE));
		}
	} else {
		for (guint i = 0; i < G_N_ELEMENTS(DEFAULTS); i++)
			g_ptr_array_add(items, item_new(DEFAULTS[i].id, TRUE));
	}
}

static void save_kept(void)
{
	GString *s = g_string_new("# Apps kept in the Zurbax dock, top to bottom (desktop file names)\n");
	for (guint i = 0; i < items->len; i++) {
		Item *it = g_ptr_array_index(items, i);
		if (it->kept)
			g_string_append_printf(s, "%s\n", it->id);
	}
	g_autofree char *path = zx_config_path("dock");
	g_autofree char *dir = g_path_get_dirname(path);
	g_mkdir_with_parents(dir, 0755);
	g_file_set_contents(path, s->str, -1, NULL);
	g_string_free(s, TRUE);
}

/* --------------------------------------------------------- open windows */

static char *desktop_id_for(const char *app_id, const char *title)
{
	if (!app_id || !*app_id)
		return NULL;
	for (guint i = 0; i < G_N_ELEMENTS(MATCH); i++)
		if (g_str_equal(MATCH[i].app_id, app_id) &&
		    (!MATCH[i].title_prefix || (title && g_str_has_prefix(title, MATCH[i].title_prefix))))
			return g_strdup(MATCH[i].id);
	g_autofree char *exact = g_strdup_printf("%s.desktop", app_id);
	g_autoptr(GDesktopAppInfo) d = g_desktop_app_info_new(exact);
	if (d)
		return g_steal_pointer(&exact);
	g_autofree char *lower = g_ascii_strdown(exact, -1);
	g_autoptr(GDesktopAppInfo) d2 = g_desktop_app_info_new(lower);
	if (d2)
		return g_steal_pointer(&lower);
	/* a desktop file that names this window class */
	GList *all = g_app_info_get_all();
	char *found = NULL;
	for (GList *l = all; l && !found; l = l->next) {
		const char *wm = g_desktop_app_info_get_startup_wm_class(G_DESKTOP_APP_INFO(l->data));
		if (wm && g_ascii_strcasecmp(wm, app_id) == 0)
			found = g_strdup(g_app_info_get_id(l->data));
	}
	g_list_free_full(all, g_object_unref);
	return found ? found : g_strdup_printf("window:%s", app_id);
}

static void collect(JsonObject *node)
{
	const char *type = json_object_get_string_member_with_default(node, "type", "");
	if (g_str_equal(type, "con") || g_str_equal(type, "floating_con")) {
		JsonNode *aid = json_object_get_member(node, "app_id");
		const char *app_id = aid && !json_node_is_null(aid) ? json_node_get_string(aid) : NULL;
		if (!app_id && json_object_has_member(node, "window_properties"))
			app_id = json_object_get_string_member_with_default(
				json_object_get_object_member(node, "window_properties"), "class", NULL);
		JsonNode *nm = json_object_get_member(node, "name");
		const char *title = nm && !json_node_is_null(nm) ? json_node_get_string(nm) : NULL;
		gboolean is_window = app_id || json_object_has_member(node, "window_properties");
		if (is_window && app_id && !g_str_has_prefix(app_id, "zurbax-dock") && !g_str_has_prefix(app_id, "zurbax-bar") &&
		    !g_str_has_prefix(app_id, "zurbax-desktop") && !g_str_has_prefix(app_id, "zurbax-launcher") &&
		    !g_str_has_prefix(app_id, "zurbax-launchpad") && !(title && g_str_has_prefix(title, "zurbax-"))) {
			g_autofree char *id = desktop_id_for(app_id, title);
			Item *it = find_item(id);
			if (!it) {
				it = item_new(id, FALSE);
				if (g_str_has_prefix(id, "window:")) {
					g_free(it->name);
					it->name = g_strdup(title && *title ? title : app_id);
					it->icon = g_strdup("application-x-executable-symbolic");
				}
				g_ptr_array_add(items, it);
			}
			gint64 con = json_object_get_int_member(node, "id");
			g_array_append_val(it->windows, con);
			if (json_object_get_boolean_member_with_default(node, "focused", FALSE)) {
				it->focused = TRUE;
				focused_con = con;
			}
		}
	}
	const char *kids[] = { "nodes", "floating_nodes" };
	for (guint k = 0; k < 2; k++) {
		JsonArray *a = json_object_has_member(node, kids[k]) ? json_object_get_array_member(node, kids[k]) : NULL;
		for (guint i = 0; a && i < json_array_get_length(a); i++)
			collect(json_array_get_object_element(a, i));
	}
}

static void rebuild(void);

static void read_windows(void)
{
	for (guint i = 0; i < items->len; i++) {
		Item *it = g_ptr_array_index(items, i);
		g_array_set_size(it->windows, 0);
		it->focused = FALSE;
	}
	focused_con = -1;
	gsize len = 0;
	g_autofree char *tree = zx_sway_request(ZX_IPC_GET_TREE, "", &len);
	if (tree) {
		g_autoptr(JsonParser) p = json_parser_new();
		if (json_parser_load_from_data(p, tree, (gssize)len, NULL) && JSON_NODE_HOLDS_OBJECT(json_parser_get_root(p)))
			collect(json_node_get_object(json_parser_get_root(p)));
	}
	/* closed apps that aren't kept leave the dock */
	for (guint i = items->len; i-- > 0;) {
		Item *it = g_ptr_array_index(items, i);
		if (!it->kept && it->windows->len == 0)
			g_ptr_array_remove_index(items, i);
	}
}

static gboolean refresh(gpointer d)
{
	refresh_id = 0;
	read_windows();
	rebuild();
	return G_SOURCE_REMOVE;
}

static void on_sway_event(guint32 type, const char *json, gpointer data)
{
	if (!refresh_id)
		refresh_id = g_timeout_add(60, refresh, NULL);
}

/* -------------------------------------------------------------- actions */

static void launch(Item *it)
{
	if (it->app) {
		g_autoptr(GAppLaunchContext) ctx = G_APP_LAUNCH_CONTEXT(gdk_display_get_app_launch_context(gdk_display_get_default()));
		g_autoptr(GError) err = NULL;
		if (g_app_info_launch(it->app, NULL, ctx, &err))
			return;
		g_printerr("zurbax-dock: %s\n", err->message);
	}
	if (it->command)
		zx_spawn(it->command);
}

static void activate_item(Item *it)
{
	if (it->windows->len == 0) {
		launch(it);
		return;
	}
	/* in front already: its next window; otherwise its first */
	guint next = 0;
	for (guint i = 0; it->focused && i < it->windows->len; i++)
		if (g_array_index(it->windows, gint64, i) == focused_con)
			next = (i + 1) % it->windows->len;
	g_autofree char *cmd = g_strdup_printf("[con_id=%" G_GINT64_FORMAT "] focus", g_array_index(it->windows, gint64, next));
	zx_sway_command(cmd);
}

static Item *item_of(GtkWidget *w)
{
	const char *id = g_object_get_data(G_OBJECT(w), "item");
	return id ? find_item(id) : NULL;
}

static void on_click(GtkGestureClick *g, int n, double x, double y, GtkWidget *w)
{
	Item *it = item_of(w);
	if (!it)
		return;
	guint button = gtk_gesture_single_get_current_button(GTK_GESTURE_SINGLE(g));
	if (button == GDK_BUTTON_MIDDLE)
		launch(it);
	else
		activate_item(it);
}

static void toggle_kept(GtkButton *b, GtkWidget *w)
{
	Item *it = item_of(w);
	gtk_popover_popdown(GTK_POPOVER(gtk_widget_get_ancestor(GTK_WIDGET(b), GTK_TYPE_POPOVER)));
	if (!it)
		return;
	it->kept = !it->kept;
	if (it->kept) { /* to the end of the kept apps */
		g_ptr_array_remove(items, it);
		guint pos = 0;
		while (pos < items->len && ((Item *)g_ptr_array_index(items, pos))->kept)
			pos++;
		g_ptr_array_insert(items, (gint)pos, it);
	}
	save_kept();
	refresh(NULL);
}

static void new_window(GtkButton *b, GtkWidget *w)
{
	gtk_popover_popdown(GTK_POPOVER(gtk_widget_get_ancestor(GTK_WIDGET(b), GTK_TYPE_POPOVER)));
	Item *it = item_of(w);
	if (it)
		launch(it);
}

static void on_right_click(GtkGestureClick *g, int n, double x, double y, GtkWidget *w)
{
	Item *it = item_of(w);
	if (!it || g_str_has_prefix(it->id, "window:"))
		return;
	GtkWidget *pop = gtk_popover_new();
	gtk_widget_add_css_class(pop, "zx-dock-menu");
	gtk_popover_set_position(GTK_POPOVER(pop), GTK_POS_RIGHT);
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 2);
	GtkWidget *title = gtk_label_new(it->name);
	gtk_widget_add_css_class(title, "title");
	gtk_label_set_xalign(GTK_LABEL(title), 0);
	gtk_box_append(GTK_BOX(box), title);
	GtkWidget *nw = gtk_button_new_with_label("New window");
	g_signal_connect(nw, "clicked", G_CALLBACK(new_window), w);
	gtk_box_append(GTK_BOX(box), nw);
	GtkWidget *keep = gtk_button_new_with_label(it->kept ? "Remove from dock" : "Keep in dock");
	g_signal_connect(keep, "clicked", G_CALLBACK(toggle_kept), w);
	gtk_box_append(GTK_BOX(box), keep);
	gtk_popover_set_child(GTK_POPOVER(pop), box);
	gtk_widget_set_parent(pop, w);
	g_signal_connect(pop, "closed", G_CALLBACK(gtk_widget_unparent), NULL);
	gtk_popover_popup(GTK_POPOVER(pop));
}

/* --------------------------------------------------------------- widgets */

static GtkWidget *icon_for(Item *it)
{
	GIcon *gi = it->app ? g_app_info_get_icon(it->app) : NULL;
	if (gi) {
		GtkWidget *img = gtk_image_new_from_gicon(gi);
		gtk_image_set_pixel_size(GTK_IMAGE(img), 46);
		gtk_widget_add_css_class(img, "icon");
		return img;
	}
	/* no app icon: a plain symbol on a tile of the same size */
	GtkWidget *t = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(t, "icon");
	gtk_widget_add_css_class(t, "fallback");
	GtkWidget *img = gtk_image_new_from_icon_name(it->icon ? it->icon : "application-x-executable-symbolic");
	gtk_image_set_pixel_size(GTK_IMAGE(img), 22);
	gtk_widget_set_halign(img, GTK_ALIGN_CENTER);
	gtk_widget_set_valign(img, GTK_ALIGN_CENTER);
	gtk_widget_set_hexpand(img, TRUE);
	gtk_widget_set_vexpand(img, TRUE);
	gtk_box_append(GTK_BOX(t), img);
	return t;
}

static GtkWidget *row_with(GtkWidget *icon, const char *state)
{
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_add_css_class(row, "zx-dock-item");
	gtk_widget_set_vexpand(row, FALSE);
	gtk_widget_set_hexpand(row, FALSE);
	GtkWidget *dot = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_add_css_class(dot, "ind");
	if (state)
		gtk_widget_add_css_class(dot, state);
	gtk_widget_set_valign(dot, GTK_ALIGN_CENTER);
	gtk_box_append(GTK_BOX(row), dot);
	gtk_widget_set_valign(icon, GTK_ALIGN_CENTER);
	gtk_box_append(GTK_BOX(row), icon);
	return row;
}

static GtkWidget *tile(Item *it)
{
	GtkWidget *t = icon_for(it);
	GtkWidget *row = row_with(t, it->focused ? "focused" : it->windows->len ? "open" : NULL);
	gtk_widget_set_tooltip_text(t, it->name);
	g_object_set_data_full(G_OBJECT(t), "item", g_strdup(it->id), g_free);
	GtkGesture *left = gtk_gesture_click_new();
	gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(left), 0);
	g_signal_connect(left, "released", G_CALLBACK(on_click), t);
	GtkGesture *right = gtk_gesture_click_new();
	gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(right), GDK_BUTTON_SECONDARY);
	g_signal_connect(right, "pressed", G_CALLBACK(on_right_click), t);
	gtk_widget_add_controller(t, GTK_EVENT_CONTROLLER(right));
	gtk_widget_add_controller(t, GTK_EVENT_CONTROLLER(left));
	gtk_widget_set_cursor_from_name(t, "pointer");
	return row;
}

static void open_launchpad(GtkGestureClick *g, int n, double x, double y, gpointer d)
{
	zx_spawn("zurbax-launchpad");
}

static GtkWidget *launchpad_tile(void)
{
	GtkWidget *t = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(t, "icon");
	gtk_widget_add_css_class(t, "launchpad");
	/* a 3×3 grid of squares, like Launchpad's icon */
	GtkWidget *grid = gtk_grid_new();
	gtk_grid_set_row_spacing(GTK_GRID(grid), 4);
	gtk_grid_set_column_spacing(GTK_GRID(grid), 4);
	gtk_widget_set_halign(grid, GTK_ALIGN_CENTER);
	gtk_widget_set_valign(grid, GTK_ALIGN_CENTER);
	gtk_widget_set_hexpand(grid, TRUE);
	gtk_widget_set_vexpand(grid, TRUE);
	for (int i = 0; i < 9; i++) {
		GtkWidget *sq = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
		gtk_widget_add_css_class(sq, "sq");
		if (i == 4)
			gtk_widget_add_css_class(sq, "mid");
		gtk_grid_attach(GTK_GRID(grid), sq, i % 3, i / 3, 1, 1);
	}
	gtk_box_append(GTK_BOX(t), grid);
	gtk_widget_set_tooltip_text(t, "Launchpad");
	GtkGesture *c = gtk_gesture_click_new();
	g_signal_connect(c, "released", G_CALLBACK(open_launchpad), NULL);
	gtk_widget_add_controller(t, GTK_EVENT_CONTROLLER(c));
	gtk_widget_set_cursor_from_name(t, "pointer");
	return row_with(t, NULL);
}

static void rebuild(void)
{
	for (guint d = 0; d < docks->len; d++) {
		GtkWidget *col = g_ptr_array_index(docks, d);
		GtkWidget *child;
		while ((child = gtk_widget_get_first_child(col)))
			gtk_box_remove(GTK_BOX(col), child);
		gtk_box_append(GTK_BOX(col), launchpad_tile());
		gboolean sep = FALSE;
		for (guint i = 0; i < items->len; i++) {
			Item *it = g_ptr_array_index(items, i);
			if (!it->kept && !sep) {
				GtkWidget *s = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
				gtk_widget_add_css_class(s, "sep");
				gtk_box_append(GTK_BOX(col), s);
				sep = TRUE;
			}
			gtk_box_append(GTK_BOX(col), tile(it));
		}
	}
}

static void dock_new(GtkApplication *app, GdkMonitor *monitor)
{
	GtkWidget *win = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(win), "zurbax-dock");
	gtk_widget_add_css_class(win, "zx-dock");
	gtk_window_set_decorated(GTK_WINDOW(win), FALSE);
#ifdef HAVE_LAYER_SHELL
	gtk_layer_init_for_window(GTK_WINDOW(win));
	gtk_layer_set_namespace(GTK_WINDOW(win), "zurbax-dock");
	/* the bottom layer: the bar (top layer) claims its strip first, so it
	 * spans the whole width and the dock sits below it */
	gtk_layer_set_layer(GTK_WINDOW(win), GTK_LAYER_SHELL_LAYER_BOTTOM);
	gtk_layer_set_monitor(GTK_WINDOW(win), monitor);
	/* left edge only: centred top to bottom, like the macOS dock */
	gtk_layer_set_anchor(GTK_WINDOW(win), GTK_LAYER_SHELL_EDGE_LEFT, TRUE);
	gtk_layer_set_margin(GTK_WINDOW(win), GTK_LAYER_SHELL_EDGE_LEFT, 6);
	gtk_layer_auto_exclusive_zone_enable(GTK_WINDOW(win));
#endif
	GtkWidget *panel = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(panel, "zx-dock-panel");
	gtk_widget_set_valign(panel, GTK_ALIGN_CENTER);
	GtkWidget *col = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(col, "zx-dock-col");
	gtk_box_append(GTK_BOX(panel), col);
	gtk_window_set_child(GTK_WINDOW(win), panel);
	g_ptr_array_add(docks, col);
	gtk_window_present(GTK_WINDOW(win));
}

static void activate(GtkApplication *app, gpointer data)
{
	if (docks)
		return;
	zx_theme_init();
	docks = g_ptr_array_new();
	items = g_ptr_array_new_with_free_func((GDestroyNotify)item_free);
	load_kept();
	GListModel *monitors = gdk_display_get_monitors(gdk_display_get_default());
	for (guint i = 0; i < g_list_model_get_n_items(monitors); i++) {
		g_autoptr(GdkMonitor) m = g_list_model_get_item(monitors, i);
		dock_new(app, m);
	}
	refresh(NULL);
	zx_sway_subscribe("[\"window\",\"workspace\"]", on_sway_event, NULL);
	g_printerr("zurbax-dock: ready (%u monitor%s)\n", docks->len, docks->len == 1 ? "" : "s");
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Dock", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	return g_application_run(G_APPLICATION(app), argc, argv);
}
