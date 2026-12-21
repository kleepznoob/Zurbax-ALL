/* zurbax-bar: the Zurbax menu bar.
 *
 * Left: the Z menu (about, apps, theme, lock, sleep, restart, shut down) and
 * the name of the app in front. Centre: the Spaces (workspaces) as dots, the
 * current one a red pill. Right: small status icons, the Control Center
 * (Wi-Fi, Bluetooth, Do Not Disturb, sound, brightness) and the date and
 * time. One bar per monitor, a see-through layer-shell surface (the
 * compositor blurs what is behind it) that reserves its space. */
#include "zx.h"

#include <gio/gdesktopappinfo.h>
#include <json-glib/json-glib.h>
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

typedef struct {
	GtkWidget *pop, *wifi, *wifi_sub, *bt, *bt_sub, *dnd, *dnd_sub, *vol, *bright, *bright_row;
	gboolean updating; /* filling in the current state: not the person's change */
} ControlCenter;

typedef struct {
	GtkWidget *window;
	GtkWidget *workspaces;
	GtkWidget *app;
	GtkWidget *clock;
	GtkWidget *net, *net_icon, *vol, *vol_icon, *bt, *bt_icon, *cpu, *bat, *bat_icon;
	ControlCenter cc;
	GtkWidget *zpop; /* the Z menu */
	char *output; /* sway output name of this bar's monitor */
} Bar;

static GPtrArray *bars;
static guint64 cpu_prev_idle, cpu_prev_total;
static char cpu_text[64] = "CPU", mem_text[64] = "";
#define PERSISTENT_WORKSPACES 5

/* ------------------------------------------------------------ helpers */

/* An icon (or a short text) button; values go in its tooltip. */
static GtkWidget *module(const char *css, const char *icon_name, const char *text, GtkWidget **icon_out)
{
	GtkWidget *btn = gtk_button_new();
	gtk_widget_add_css_class(btn, "module");
	if (css)
		gtk_widget_add_css_class(btn, css);
	gtk_widget_set_focus_on_click(btn, FALSE);
	GtkWidget *child;
	if (icon_name) {
		child = gtk_image_new_from_icon_name(icon_name);
		if (icon_out)
			*icon_out = child;
	} else {
		child = gtk_label_new(text);
	}
	gtk_button_set_child(GTK_BUTTON(btn), child);
	return btn;
}

static void on_spawn(GtkButton *b, gpointer cmd)
{
	(void)b;
	zx_spawn(cmd);
}

static void clear_box(GtkWidget *box)
{
	GtkWidget *c;
	while ((c = gtk_widget_get_first_child(box)))
		gtk_box_remove(GTK_BOX(box), c);
}

/* -------------------------------------------------------- workspaces */

static void ws_clicked(GtkButton *b, gpointer data)
{
	(void)data;
	const char *name = g_object_get_data(G_OBJECT(b), "ws");
	g_autofree char *q = g_strdup_printf("workspace number %s", name);
	zx_sway_command(q);
}

typedef struct {
	char name[32];
	int num;
	gboolean exists, focused, visible, urgent;
} Ws;

static gint ws_cmp(gconstpointer a, gconstpointer b)
{
	const Ws *x = a, *y = b;
	return x->num - y->num;
}

/* Workspaces 1-5 always show (like Omarchy); others appear while they exist.
 * The current one is bright, ones with windows normal, empty ones dim. */
static void refresh_workspaces(void)
{
	gsize len = 0;
	g_autofree char *json = zx_sway_request(ZX_IPC_GET_WORKSPACES, "", &len);
	if (!json)
		return;
	g_autoptr(JsonParser) p = json_parser_new();
	if (!json_parser_load_from_data(p, json, (gssize)len, NULL) || !JSON_NODE_HOLDS_ARRAY(json_parser_get_root(p)))
		return;
	JsonArray *arr = json_node_get_array(json_parser_get_root(p));

	for (guint b = 0; b < bars->len; b++) {
		Bar *bar = g_ptr_array_index(bars, b);
		g_autoptr(GArray) ws = g_array_new(FALSE, TRUE, sizeof(Ws));
		for (int n = 1; n <= PERSISTENT_WORKSPACES; n++) {
			Ws w = { .num = n };
			g_snprintf(w.name, sizeof w.name, "%d", n);
			g_array_append_val(ws, w);
		}
		for (guint i = 0; i < json_array_get_length(arr); i++) {
			JsonObject *o = json_array_get_object_element(arr, i);
			const char *output = json_object_get_string_member_with_default(o, "output", "");
			gboolean here = !bar->output || !*bar->output || g_strcmp0(output, bar->output) == 0;
			int num = (int)json_object_get_int_member_with_default(o, "num", -1);
			Ws *w = NULL;
			for (guint k = 0; k < ws->len; k++)
				if (g_array_index(ws, Ws, k).num == num)
					w = &g_array_index(ws, Ws, k);
			if (!w) {
				if (!here || num < 1)
					continue; /* other monitors' extra workspaces stay on their bar */
				Ws nw = { .num = num };
				g_snprintf(nw.name, sizeof nw.name, "%d", num);
				g_array_append_val(ws, nw);
				w = &g_array_index(ws, Ws, ws->len - 1);
			}
			w->exists = TRUE;
			if (here) {
				w->focused = json_object_get_boolean_member_with_default(o, "focused", FALSE);
				w->visible = json_object_get_boolean_member_with_default(o, "visible", FALSE);
			}
			w->urgent = json_object_get_boolean_member_with_default(o, "urgent", FALSE);
		}
		g_array_sort(ws, ws_cmp);
		clear_box(bar->workspaces);
		for (guint k = 0; k < ws->len; k++) {
			Ws *w = &g_array_index(ws, Ws, k);
			GtkWidget *btn = gtk_button_new();
			GtkWidget *dot = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
			gtk_widget_add_css_class(dot, "dot");
			gtk_widget_set_valign(dot, GTK_ALIGN_CENTER);
			gtk_button_set_child(GTK_BUTTON(btn), dot);
			g_autofree char *tip = g_strdup_printf("Space %s", w->name);
			gtk_widget_set_tooltip_text(btn, tip);
			gtk_widget_add_css_class(btn, "ws");
			gtk_widget_set_focus_on_click(btn, FALSE);
			gtk_widget_add_css_class(btn, w->focused ? "focused" : w->visible ? "visible" : w->exists ? "occupied" : "empty");
			if (w->urgent)
				gtk_widget_add_css_class(btn, "urgent");
			g_object_set_data_full(G_OBJECT(btn), "ws", g_strdup(w->name), g_free);
			g_signal_connect(btn, "clicked", G_CALLBACK(ws_clicked), NULL);
			gtk_box_append(GTK_BOX(bar->workspaces), btn);
		}
	}
}

/* ------------------------------------------------- the app in front */

static const char *AGENTS[] = { "Claude Code", "Codex", "Gemini CLI", "opencode", "Ollama", NULL };

static char *app_name(const char *app_id, const char *title)
{
	if (!app_id || !*app_id)
		return g_strdup(title && *title ? title : "Zurbax");
	if (g_str_equal(app_id, "foot") || g_str_equal(app_id, "footclient")) {
		for (int i = 0; title && AGENTS[i]; i++)
			if (g_str_has_prefix(title, AGENTS[i]))
				return g_strdup(AGENTS[i]);
		return g_strdup("Terminal");
	}
	if (g_str_equal(app_id, "code") || g_str_equal(app_id, "code-url-handler"))
		return g_strdup("VS Code");
	if (g_str_has_prefix(app_id, "zurbax-") || g_str_has_prefix(app_id, "org.zurbax.")) {
		const char *rest = app_id + (g_str_has_prefix(app_id, "zurbax-") ? 7 : 11);
		g_autofree char *r = g_strdup(rest);
		r[0] = g_ascii_toupper(r[0]);
		return g_strdup_printf("Zurbax %s", r);
	}
	g_autofree char *id = g_strdup_printf("%s.desktop", app_id);
	g_autoptr(GDesktopAppInfo) d = g_desktop_app_info_new(id);
	if (!d) {
		g_autofree char *lower = g_ascii_strdown(id, -1);
		d = g_desktop_app_info_new(lower);
	}
	if (d)
		return g_strdup(g_app_info_get_name(G_APP_INFO(d)));
	/* org.example.App → App; foo-bar → Foo-bar */
	const char *dot = strrchr(app_id, '.');
	g_autofree char *base = g_strdup(dot && dot[1] ? dot + 1 : app_id);
	base[0] = g_ascii_toupper(base[0]);
	return g_steal_pointer(&base);
}

static JsonObject *find_focused(JsonObject *node)
{
	if (json_object_get_boolean_member_with_default(node, "focused", FALSE))
		return node;
	const char *kids[] = { "nodes", "floating_nodes" };
	for (guint k = 0; k < 2; k++) {
		JsonArray *a = json_object_has_member(node, kids[k]) ? json_object_get_array_member(node, kids[k]) : NULL;
		for (guint i = 0; a && i < json_array_get_length(a); i++) {
			JsonObject *f = find_focused(json_array_get_object_element(a, i));
			if (f)
				return f;
		}
	}
	return NULL;
}

static void refresh_app(void)
{
	gsize len = 0;
	g_autofree char *json = zx_sway_request(ZX_IPC_GET_TREE, "", &len);
	g_autofree char *name = NULL;
	if (json) {
		g_autoptr(JsonParser) p = json_parser_new();
		if (json_parser_load_from_data(p, json, (gssize)len, NULL) && JSON_NODE_HOLDS_OBJECT(json_parser_get_root(p))) {
			JsonObject *f = find_focused(json_node_get_object(json_parser_get_root(p)));
			const char *type = f ? json_object_get_string_member_with_default(f, "type", "") : "";
			if (f && (g_str_equal(type, "con") || g_str_equal(type, "floating_con"))) {
				JsonNode *aid = json_object_get_member(f, "app_id");
				const char *app_id = aid && !json_node_is_null(aid) ? json_node_get_string(aid) : NULL;
				if (!app_id && json_object_has_member(f, "window_properties"))
					app_id = json_object_get_string_member_with_default(json_object_get_object_member(f, "window_properties"), "class", NULL);
				JsonNode *nm = json_object_get_member(f, "name");
				name = app_name(app_id, nm && !json_node_is_null(nm) ? json_node_get_string(nm) : NULL);
			}
		}
	}
	for (guint b = 0; b < bars->len; b++)
		gtk_label_set_text(GTK_LABEL(((Bar *)g_ptr_array_index(bars, b))->app), name ? name : "Zurbax");
}

static void on_sway_event(guint32 type, const char *json, gpointer data)
{
	(void)json; (void)data;
	if (type == ZX_EVENT_WORKSPACE || type == ZX_EVENT_WINDOW) {
		refresh_workspaces();
		refresh_app();
	}
}

/* ----------------------------------------------------- clock and stats */

static gboolean tick_clock(gpointer data)
{
	(void)data;
	g_autoptr(GDateTime) now = g_date_time_new_now_local();
	g_autofree char *text = g_date_time_format(now, "%a %-d %b   %H:%M");
	g_autofree char *full = g_date_time_format(now, "%A %d %B %Y");
	for (guint b = 0; b < bars->len; b++) {
		GtkWidget *c = ((Bar *)g_ptr_array_index(bars, b))->clock;
		gtk_label_set_text(GTK_LABEL(c), text);
		gtk_widget_set_tooltip_text(c, full);
	}
	return G_SOURCE_CONTINUE;
}

static void set_tip_all(gsize offset, const char *text)
{
	for (guint b = 0; b < bars->len; b++) {
		GtkWidget *w = G_STRUCT_MEMBER(GtkWidget *, g_ptr_array_index(bars, b), offset);
		if (w)
			gtk_widget_set_tooltip_text(w, text);
	}
}

static void set_icon_all(gsize offset, const char *icon)
{
	for (guint b = 0; b < bars->len; b++) {
		GtkWidget *w = G_STRUCT_MEMBER(GtkWidget *, g_ptr_array_index(bars, b), offset);
		if (w)
			gtk_image_set_from_icon_name(GTK_IMAGE(w), icon);
	}
}

static gboolean tick_stats(gpointer data)
{
	(void)data;
	g_autofree char *stat = NULL;
	if (g_file_get_contents("/proc/stat", &stat, NULL, NULL)) {
		guint64 v[8] = { 0 };
		if (sscanf(stat, "cpu %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT
				 " %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT " %" G_GUINT64_FORMAT,
			   &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &v[7]) >= 4) {
			guint64 idle = v[3] + v[4], total = 0;
			for (int i = 0; i < 8; i++)
				total += v[i];
			if (cpu_prev_total && total > cpu_prev_total) {
				double busy = 1.0 - (double)(idle - cpu_prev_idle) / (double)(total - cpu_prev_total);
				g_snprintf(cpu_text, sizeof cpu_text, "CPU %.0f%%", busy * 100.0);
			}
			cpu_prev_idle = idle;
			cpu_prev_total = total;
		}
	}
	g_autofree char *mem = NULL;
	if (g_file_get_contents("/proc/meminfo", &mem, NULL, NULL)) {
		guint64 total = 0, avail = 0;
		const char *t = strstr(mem, "MemTotal:"), *a = strstr(mem, "MemAvailable:");
		if (t && a && sscanf(t, "MemTotal: %" G_GUINT64_FORMAT, &total) == 1 &&
		    sscanf(a, "MemAvailable: %" G_GUINT64_FORMAT, &avail) == 1 && total) {
			g_snprintf(mem_text, sizeof mem_text, "Memory %.1f of %.1f GB", (double)(total - avail) / 1048576.0, (double)total / 1048576.0);
		}
	}
	{
		g_autofree char *tip = g_strdup_printf("%s\n%s\nClick for btop", cpu_text, mem_text);
		set_tip_all(G_STRUCT_OFFSET(Bar, cpu), tip);
	}
	/* battery: first BAT* in /sys/class/power_supply */
	g_autoptr(GDir) d = g_dir_open("/sys/class/power_supply", 0, NULL);
	const char *e;
	gboolean have = FALSE;
	while (d && (e = g_dir_read_name(d))) {
		if (!g_str_has_prefix(e, "BAT"))
			continue;
		g_autofree char *cap_path = g_strdup_printf("/sys/class/power_supply/%s/capacity", e);
		g_autofree char *st_path = g_strdup_printf("/sys/class/power_supply/%s/status", e);
		g_autofree char *cap = NULL, *st = NULL;
		if (!g_file_get_contents(cap_path, &cap, NULL, NULL))
			continue;
		g_file_get_contents(st_path, &st, NULL, NULL);
		int pct = atoi(cap);
		gboolean charging = st && g_str_has_prefix(st, "Charging");
		g_autofree char *t = g_strdup_printf("Battery %d%%%s", pct, charging ? ", charging" : "");
		set_tip_all(G_STRUCT_OFFSET(Bar, bat), t);
		const char *icon = charging ? "battery-good-charging-symbolic"
			: pct > 80 ? "battery-full-symbolic" : pct > 40 ? "battery-good-symbolic"
			: pct > 15 ? "battery-low-symbolic" : "battery-caution-symbolic";
		set_icon_all(G_STRUCT_OFFSET(Bar, bat_icon), icon);
		have = TRUE;
		break;
	}
	for (guint b = 0; b < bars->len; b++)
		gtk_widget_set_visible(((Bar *)g_ptr_array_index(bars, b))->bat, have);
	return G_SOURCE_CONTINUE;
}

/* network and volume come from nmcli / wpctl, read without blocking the bar */

typedef void (*OutputFn)(const char *out);

static void subprocess_done(GObject *src, GAsyncResult *res, gpointer fn)
{
	g_autofree char *out = NULL;
	if (g_subprocess_communicate_utf8_finish(G_SUBPROCESS(src), res, &out, NULL, NULL))
		((OutputFn)fn)(out ? out : "");
	else
		((OutputFn)fn)(NULL);
}

static void run_async(const char *const *argv, OutputFn fn)
{
	g_autoptr(GSubprocess) p = g_subprocess_newv(argv, G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_SILENCE, NULL);
	if (!p) {
		fn(NULL);
		return;
	}
	g_subprocess_communicate_utf8_async(p, NULL, NULL, subprocess_done, (gpointer)fn);
}

static void net_result(const char *out)
{
	const char *label = "offline", *icon = "network-offline-symbolic";
	g_autofree char *conn = NULL;
	if (out) {
		g_auto(GStrv) lines = g_strsplit(out, "\n", -1);
		for (int i = 0; lines[i]; i++) {
			g_auto(GStrv) f = g_strsplit(lines[i], ":", 3);
			if (g_strv_length(f) < 3 || !g_str_equal(f[1], "connected"))
				continue;
			if (g_str_equal(f[0], "ethernet")) {
				icon = "network-wired-symbolic";
				g_free(conn);
				conn = g_strdup("wired");
				break; /* a cable wins */
			}
			if (g_str_equal(f[0], "wifi") && !conn) {
				icon = "network-wireless-signal-good-symbolic";
				conn = g_strdup(f[2]);
			}
		}
	}
	if (conn)
		label = conn;
	g_autofree char *tip = conn ? g_strdup_printf("Connected: %s\nClick for network settings", label)
				    : g_strdup("Offline\nClick to connect");
	set_tip_all(G_STRUCT_OFFSET(Bar, net), tip);
	set_icon_all(G_STRUCT_OFFSET(Bar, net_icon), icon);
}

static void vol_result(const char *out)
{
	/* "Volume: 0.45" or "Volume: 0.45 [MUTED]" */
	double v = 0;
	if (!out || sscanf(out, "Volume: %lf", &v) != 1) {
		set_tip_all(G_STRUCT_OFFSET(Bar, vol), "No sound device");
		return;
	}
	gboolean muted = strstr(out, "MUTED") != NULL;
	g_autofree char *t = g_strdup_printf("Volume %d%%%s\nScroll to change, click for settings", (int)(v * 100.0 + 0.5), muted ? " (muted)" : "");
	set_tip_all(G_STRUCT_OFFSET(Bar, vol), t);
	set_icon_all(G_STRUCT_OFFSET(Bar, vol_icon), muted ? "audio-volume-muted-symbolic"
		: v > 0.66 ? "audio-volume-high-symbolic" : v > 0.33 ? "audio-volume-medium-symbolic" : "audio-volume-low-symbolic");
}

static void bt_result(const char *out)
{
	gboolean have = out && strstr(out, "Controller") != NULL;
	gboolean on = have && strstr(out, "Powered: yes") != NULL;
	for (guint b = 0; b < bars->len; b++)
		gtk_widget_set_visible(((Bar *)g_ptr_array_index(bars, b))->bt, have);
	set_icon_all(G_STRUCT_OFFSET(Bar, bt_icon), on ? "bluetooth-active-symbolic" : "bluetooth-disabled-symbolic");
	set_tip_all(G_STRUCT_OFFSET(Bar, bt), on ? "Bluetooth on\nClick to pair devices" : "Bluetooth off\nClick for Bluetooth");
}

static gboolean tick_bt(gpointer data)
{
	(void)data;
	static const char *const argv[] = { "bluetoothctl", "show", NULL };
	run_async(argv, bt_result);
	return G_SOURCE_CONTINUE;
}

static gboolean tick_net(gpointer data)
{
	(void)data;
	static const char *const argv[] = { "nmcli", "-t", "-f", "TYPE,STATE,CONNECTION", "device", NULL };
	run_async(argv, net_result);
	return G_SOURCE_CONTINUE;
}

static gboolean tick_vol(gpointer data)
{
	(void)data;
	static const char *const argv[] = { "wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@", NULL };
	run_async(argv, vol_result);
	return G_SOURCE_CONTINUE;
}

static gboolean vol_scroll(GtkEventControllerScroll *c, double dx, double dy, gpointer data)
{
	(void)c; (void)dx; (void)data;
	zx_spawn(dy < 0 ? "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 5%+" : "wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-");
	g_timeout_add(150, (GSourceFunc)tick_vol, NULL);
	return TRUE;
}

/* ------------------------------------------------------------- Z menu */

static void about(void)
{
	g_autofree char *osr = NULL, *ver = NULL;
	if (g_file_get_contents("/usr/lib/os-release", &osr, NULL, NULL)) {
		g_auto(GStrv) l = g_strsplit(osr, "\n", -1);
		for (int i = 0; l[i]; i++)
			if (g_str_has_prefix(l[i], "VERSION_ID="))
				ver = g_strdup(g_strstrip(g_strdelimit(l[i] + 11, "\"", ' ')));
	}
	gtk_show_about_dialog(NULL, "program-name", "Zurbax OS", "version", ver ? ver : "",
			      "comments", "A fast, clean desktop for making things.\nFedora inside, Zurbax on top.",
			      "website", "https://www.zurbax.com", "website-label", "zurbax.com",
			      "logo-icon-name", "computer-symbolic", "title", "About Zurbax OS", NULL);
}

static void menu_item(GtkButton *b, gpointer cmd)
{
	GtkWidget *pop = gtk_widget_get_ancestor(GTK_WIDGET(b), GTK_TYPE_POPOVER);
	if (pop)
		gtk_popover_popdown(GTK_POPOVER(pop));
	if (g_str_equal(cmd, "about"))
		about();
	else
		zx_spawn(cmd);
}

static GtkWidget *z_menu(GtkWidget **pop_out)
{
	static const struct { const char *label, *cmd; } ITEMS[] = {
		{ "About Zurbax OS", "about" }, { NULL, NULL },
		{ "Apps and commands…", "zurbax-launcher" }, { "Launchpad", "zurbax-launchpad" },
		{ "Install apps…", "zurbax-setup --apps" }, { "Change theme…", "zurbax-launcher --mode themes" },
		{ "Keyboard shortcuts", "zurbax-launcher --mode keys" }, { NULL, NULL },
		{ "Lock Screen", "swaylock -f" }, { "Sleep", "systemctl suspend" },
		{ "Restart, shut down, log out…", "zurbax-launcher --mode power" },
	};
	GtkWidget *btn = gtk_menu_button_new();
	gtk_menu_button_set_child(GTK_MENU_BUTTON(btn), gtk_label_new("Z")); /* a child: no arrow */
	gtk_widget_add_css_class(btn, "logo");
	gtk_widget_set_focus_on_click(btn, FALSE);
	GtkWidget *pop = gtk_popover_new();
	gtk_widget_add_css_class(pop, "zx-pop");
	gtk_popover_set_has_arrow(GTK_POPOVER(pop), FALSE);
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 1);
	gtk_widget_set_size_request(box, 240, -1);
	for (guint i = 0; i < G_N_ELEMENTS(ITEMS); i++) {
		if (!ITEMS[i].label) {
			GtkWidget *sep = gtk_separator_new(GTK_ORIENTATION_HORIZONTAL);
			gtk_widget_add_css_class(sep, "zmenu-sep");
			gtk_box_append(GTK_BOX(box), sep);
			continue;
		}
		GtkWidget *it = gtk_button_new_with_label(ITEMS[i].label);
		gtk_widget_add_css_class(it, "zmenu-item");
		gtk_label_set_xalign(GTK_LABEL(gtk_button_get_child(GTK_BUTTON(it))), 0);
		g_signal_connect(it, "clicked", G_CALLBACK(menu_item), (gpointer)ITEMS[i].cmd);
		gtk_box_append(GTK_BOX(box), it);
	}
	gtk_popover_set_child(GTK_POPOVER(pop), box);
	gtk_menu_button_set_popover(GTK_MENU_BUTTON(btn), pop);
	*pop_out = pop;
	return btn;
}

/* ----------------------------------------------------- Control Center */

static void cc_each(void (*fn)(ControlCenter *, const char *), const char *out)
{
	for (guint b = 0; b < bars->len; b++) {
		ControlCenter *cc = &((Bar *)g_ptr_array_index(bars, b))->cc;
		cc->updating = TRUE;
		fn(cc, out);
		cc->updating = FALSE;
	}
}

static void cc_wifi_state(ControlCenter *cc, const char *out)
{
	gboolean on = out && g_str_has_prefix(out, "enabled");
	gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(cc->wifi), on);
	if (!on)
		gtk_label_set_text(GTK_LABEL(cc->wifi_sub), "Off");
}
static void cc_wifi_result(const char *out) { cc_each(cc_wifi_state, out); }

static void cc_ssid_state(ControlCenter *cc, const char *out)
{
	if (!gtk_toggle_button_get_active(GTK_TOGGLE_BUTTON(cc->wifi)))
		return;
	const char *ssid = NULL;
	g_auto(GStrv) l = g_strsplit(out ? out : "", "\n", -1);
	for (int i = 0; l[i]; i++)
		if (g_str_has_prefix(l[i], "yes:") && l[i][4])
			ssid = l[i] + 4;
	gtk_label_set_text(GTK_LABEL(cc->wifi_sub), ssid ? ssid : "Not connected");
}
static void cc_ssid_result(const char *out) { cc_each(cc_ssid_state, out); }

static void cc_bt_state(ControlCenter *cc, const char *out)
{
	gboolean have = out && strstr(out, "Controller");
	gboolean on = have && strstr(out, "Powered: yes");
	gtk_widget_set_sensitive(cc->bt, have);
	gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(cc->bt), on);
	gtk_label_set_text(GTK_LABEL(cc->bt_sub), !have ? "Not here" : on ? "On" : "Off");
}
static void cc_bt_result(const char *out) { cc_each(cc_bt_state, out); }

static void cc_dnd_state(ControlCenter *cc, const char *out)
{
	gboolean on = out && strstr(out, "do-not-disturb");
	gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(cc->dnd), on);
	gtk_label_set_text(GTK_LABEL(cc->dnd_sub), on ? "On" : "Off");
}
static void cc_dnd_result(const char *out) { cc_each(cc_dnd_state, out); }

static void cc_vol_state(ControlCenter *cc, const char *out)
{
	double v = 0;
	if (out && sscanf(out, "Volume: %lf", &v) == 1)
		gtk_range_set_value(GTK_RANGE(cc->vol), v * 100.0);
}
static void cc_vol_result(const char *out) { cc_each(cc_vol_state, out); }

static void cc_bright_state(ControlCenter *cc, const char *out)
{
	/* brightnessctl -m: device,class,value,45%,max */
	g_auto(GStrv) f = g_strsplit(out ? out : "", ",", -1);
	gboolean have = g_strv_length(f) >= 4 && strchr(f[3], '%');
	gtk_widget_set_visible(cc->bright_row, have);
	if (have)
		gtk_range_set_value(GTK_RANGE(cc->bright), atof(f[3]));
}
static void cc_bright_result(const char *out) { cc_each(cc_bright_state, out); }

static void cc_refresh(void)
{
	static const char *const wifi[] = { "nmcli", "-t", "-f", "WIFI", "general", NULL };
	static const char *const ssid[] = { "nmcli", "-t", "-f", "ACTIVE,SSID", "device", "wifi", NULL };
	static const char *const bt[] = { "bluetoothctl", "show", NULL };
	static const char *const dnd[] = { "makoctl", "mode", NULL };
	static const char *const vol[] = { "wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@", NULL };
	static const char *const br[] = { "brightnessctl", "-m", NULL };
	run_async(wifi, cc_wifi_result);
	run_async(ssid, cc_ssid_result);
	run_async(bt, cc_bt_result);
	run_async(dnd, cc_dnd_result);
	run_async(vol, cc_vol_result);
	run_async(br, cc_bright_result);
}

static gboolean cc_refresh_later(gpointer d) { cc_refresh(); return G_SOURCE_REMOVE; }

static void cc_toggled(GtkToggleButton *t, ControlCenter *cc)
{
	if (cc->updating)
		return;
	gboolean on = gtk_toggle_button_get_active(t);
	const char *what = g_object_get_data(G_OBJECT(t), "what");
	if (g_str_equal(what, "wifi"))
		zx_spawn(on ? "nmcli radio wifi on" : "nmcli radio wifi off");
	else if (g_str_equal(what, "bt"))
		zx_spawn(on ? "bluetoothctl power on" : "bluetoothctl power off");
	else if (g_str_equal(what, "dnd"))
		zx_spawn(on ? "makoctl mode -a do-not-disturb" : "makoctl mode -r do-not-disturb");
	g_timeout_add(900, cc_refresh_later, NULL);
}

static void cc_slid(GtkRange *r, ControlCenter *cc)
{
	if (cc->updating)
		return;
	int v = (int)(gtk_range_get_value(r) + 0.5);
	g_autofree char *cmd = r == GTK_RANGE(cc->vol)
		? g_strdup_printf("wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ %d%%", v)
		: g_strdup_printf("brightnessctl -q set %d%%", MAX(v, 1));
	zx_spawn(cmd);
	g_timeout_add(200, (GSourceFunc)tick_vol, NULL);
}

static GtkWidget *cc_tile(ControlCenter *cc, const char *what, const char *icon, const char *title, GtkWidget **sub)
{
	GtkWidget *t = gtk_toggle_button_new();
	gtk_widget_add_css_class(t, "cc-tile");
	gtk_widget_set_hexpand(t, TRUE);
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 10);
	GtkWidget *ic = gtk_image_new_from_icon_name(icon);
	gtk_widget_add_css_class(ic, "cc-icon");
	gtk_box_append(GTK_BOX(row), ic);
	GtkWidget *col = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	GtkWidget *tl = gtk_label_new(title);
	gtk_widget_add_css_class(tl, "cc-title");
	gtk_label_set_xalign(GTK_LABEL(tl), 0);
	*sub = gtk_label_new("…");
	gtk_widget_add_css_class(*sub, "cc-sub");
	gtk_label_set_xalign(GTK_LABEL(*sub), 0);
	gtk_label_set_ellipsize(GTK_LABEL(*sub), PANGO_ELLIPSIZE_END);
	gtk_label_set_max_width_chars(GTK_LABEL(*sub), 14);
	gtk_box_append(GTK_BOX(col), tl);
	gtk_box_append(GTK_BOX(col), *sub);
	gtk_box_append(GTK_BOX(row), col);
	gtk_button_set_child(GTK_BUTTON(t), row);
	g_object_set_data(G_OBJECT(t), "what", (gpointer)what);
	g_signal_connect(t, "toggled", G_CALLBACK(cc_toggled), cc);
	return t;
}

static GtkWidget *cc_slider(ControlCenter *cc, const char *title, const char *icon, GtkWidget **scale)
{
	GtkWidget *card = gtk_box_new(GTK_ORIENTATION_VERTICAL, 6);
	gtk_widget_add_css_class(card, "cc-card");
	GtkWidget *l = gtk_label_new(title);
	gtk_widget_add_css_class(l, "cc-title");
	gtk_label_set_xalign(GTK_LABEL(l), 0);
	gtk_box_append(GTK_BOX(card), l);
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 8);
	gtk_box_append(GTK_BOX(row), gtk_image_new_from_icon_name(icon));
	*scale = gtk_scale_new_with_range(GTK_ORIENTATION_HORIZONTAL, 0, 100, 1);
	gtk_scale_set_draw_value(GTK_SCALE(*scale), FALSE);
	gtk_widget_set_hexpand(*scale, TRUE);
	g_signal_connect(*scale, "value-changed", G_CALLBACK(cc_slid), cc);
	gtk_box_append(GTK_BOX(row), *scale);
	gtk_box_append(GTK_BOX(card), row);
	return card;
}

static void cc_link(GtkButton *b, gpointer cmd)
{
	menu_item(b, cmd);
}

static GtkWidget *control_center(ControlCenter *cc)
{
	GtkWidget *btn = gtk_menu_button_new();
	gtk_widget_add_css_class(btn, "cc-btn");
	gtk_widget_set_focus_on_click(btn, FALSE);
	gtk_widget_set_tooltip_text(btn, "Control Center");
	/* its icon: two sliders, drawn as dots and bars (Zurbax's own) */
	GtkWidget *glyph = gtk_box_new(GTK_ORIENTATION_VERTICAL, 3);
	gtk_widget_set_valign(glyph, GTK_ALIGN_CENTER);
	for (int i = 0; i < 2; i++) {
		GtkWidget *line = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 2);
		GtkWidget *a = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0), *k = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
		gtk_widget_add_css_class(a, "bar-line");
		gtk_widget_add_css_class(k, "knob");
		if (i == 0) {
			gtk_box_append(GTK_BOX(line), k);
			gtk_box_append(GTK_BOX(line), a);
		} else {
			gtk_box_append(GTK_BOX(line), a);
			gtk_box_append(GTK_BOX(line), k);
		}
		gtk_box_append(GTK_BOX(glyph), line);
	}
	gtk_menu_button_set_child(GTK_MENU_BUTTON(btn), glyph);

	cc->pop = gtk_popover_new();
	gtk_widget_add_css_class(cc->pop, "zx-pop");
	gtk_popover_set_has_arrow(GTK_POPOVER(cc->pop), FALSE);
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 8);
	gtk_widget_set_size_request(box, 300, -1);
	GtkWidget *grid = gtk_grid_new();
	gtk_grid_set_row_spacing(GTK_GRID(grid), 8);
	gtk_grid_set_column_spacing(GTK_GRID(grid), 8);
	gtk_grid_set_column_homogeneous(GTK_GRID(grid), TRUE);
	cc->wifi = cc_tile(cc, "wifi", "network-wireless-symbolic", "Wi-Fi", &cc->wifi_sub);
	cc->bt = cc_tile(cc, "bt", "bluetooth-symbolic", "Bluetooth", &cc->bt_sub);
	cc->dnd = cc_tile(cc, "dnd", "notifications-disabled-symbolic", "Do Not Disturb", &cc->dnd_sub);
	gtk_grid_attach(GTK_GRID(grid), cc->wifi, 0, 0, 1, 1);
	gtk_grid_attach(GTK_GRID(grid), cc->bt, 1, 0, 1, 1);
	gtk_grid_attach(GTK_GRID(grid), cc->dnd, 0, 1, 2, 1);
	gtk_box_append(GTK_BOX(box), grid);
	gtk_box_append(GTK_BOX(box), cc_slider(cc, "Sound", "audio-volume-high-symbolic", &cc->vol));
	cc->bright_row = cc_slider(cc, "Display", "display-brightness-symbolic", &cc->bright);
	gtk_box_append(GTK_BOX(box), cc->bright_row);
	GtkWidget *links = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 6);
	gtk_box_set_homogeneous(GTK_BOX(links), TRUE);
	static const struct { const char *label, *cmd; } LINKS[] = {
		{ "Network…", "foot --title Network nmtui" }, { "Sound…", "pavucontrol" }, { "Displays…", "wdisplays" },
	};
	for (guint i = 0; i < G_N_ELEMENTS(LINKS); i++) {
		GtkWidget *b = gtk_button_new_with_label(LINKS[i].label);
		gtk_widget_add_css_class(b, "cc-link");
		g_signal_connect(b, "clicked", G_CALLBACK(cc_link), (gpointer)LINKS[i].cmd);
		gtk_box_append(GTK_BOX(links), b);
	}
	gtk_box_append(GTK_BOX(box), links);
	gtk_popover_set_child(GTK_POPOVER(cc->pop), box);
	g_signal_connect_swapped(cc->pop, "show", G_CALLBACK(cc_refresh), NULL);
	gtk_menu_button_set_popover(GTK_MENU_BUTTON(btn), cc->pop);
	return btn;
}

/* -------------------------------------------------------------- window */

static Bar *bar_new(GtkApplication *app, GdkMonitor *monitor)
{
	Bar *bar = g_new0(Bar, 1);
	bar->output = g_strdup(gdk_monitor_get_connector(monitor));
	bar->window = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(bar->window), "zurbax-bar");
	gtk_widget_add_css_class(bar->window, "zx-bar");
	gtk_window_set_decorated(GTK_WINDOW(bar->window), FALSE);
#ifdef HAVE_LAYER_SHELL
	gtk_layer_init_for_window(GTK_WINDOW(bar->window));
	gtk_layer_set_namespace(GTK_WINDOW(bar->window), "zurbax-bar");
	gtk_layer_set_layer(GTK_WINDOW(bar->window), GTK_LAYER_SHELL_LAYER_TOP);
	gtk_layer_set_monitor(GTK_WINDOW(bar->window), monitor);
	gtk_layer_set_anchor(GTK_WINDOW(bar->window), GTK_LAYER_SHELL_EDGE_TOP, TRUE);
	gtk_layer_set_anchor(GTK_WINDOW(bar->window), GTK_LAYER_SHELL_EDGE_LEFT, TRUE);
	gtk_layer_set_anchor(GTK_WINDOW(bar->window), GTK_LAYER_SHELL_EDGE_RIGHT, TRUE);
	gtk_layer_auto_exclusive_zone_enable(GTK_WINDOW(bar->window));
#else
	GdkRectangle geo;
	gdk_monitor_get_geometry(monitor, &geo);
	gtk_window_set_default_size(GTK_WINDOW(bar->window), geo.width, 30);
#endif

	GtkWidget *center = gtk_center_box_new();
	gtk_widget_add_css_class(center, "zx-bar-row");

	/* left: the Z menu and the app in front */
	GtkWidget *left = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_box_append(GTK_BOX(left), z_menu(&bar->zpop));
	bar->app = gtk_label_new("Zurbax");
	gtk_widget_add_css_class(bar->app, "app");
	gtk_box_append(GTK_BOX(left), bar->app);
	gtk_center_box_set_start_widget(GTK_CENTER_BOX(center), left);

	/* centre: the Spaces */
	bar->workspaces = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_add_css_class(bar->workspaces, "spaces");
	gtk_center_box_set_center_widget(GTK_CENTER_BOX(center), bar->workspaces);

	/* right: status icons, the Control Center, the date and time */
	GtkWidget *right = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	GtkWidget *ai = module("ai", NULL, "AI", NULL);
	gtk_widget_set_tooltip_text(ai, "AI agents (Super+A)");
	g_signal_connect(ai, "clicked", G_CALLBACK(on_spawn), (gpointer) "zurbax-launcher --mode agents");
	gtk_box_append(GTK_BOX(right), ai);

	bar->bat = module("bat", "battery-good-symbolic", NULL, &bar->bat_icon);
	gtk_widget_set_visible(bar->bat, FALSE);
	gtk_box_append(GTK_BOX(right), bar->bat);

	bar->bt = module("bt", "bluetooth-active-symbolic", NULL, &bar->bt_icon);
	gtk_widget_set_visible(bar->bt, FALSE);
	g_signal_connect(bar->bt, "clicked", G_CALLBACK(on_spawn), (gpointer) "foot --title Bluetooth bluetoothctl");
	gtk_box_append(GTK_BOX(right), bar->bt);

	bar->net = module("net", "network-offline-symbolic", NULL, &bar->net_icon);
	g_signal_connect(bar->net, "clicked", G_CALLBACK(on_spawn), (gpointer) "foot --title Network nmtui");
	gtk_box_append(GTK_BOX(right), bar->net);

	bar->vol = module("vol", "audio-volume-medium-symbolic", NULL, &bar->vol_icon);
	g_signal_connect(bar->vol, "clicked", G_CALLBACK(on_spawn), (gpointer) "pavucontrol");
	GtkEventController *sc = gtk_event_controller_scroll_new(GTK_EVENT_CONTROLLER_SCROLL_VERTICAL);
	g_signal_connect(sc, "scroll", G_CALLBACK(vol_scroll), NULL);
	gtk_widget_add_controller(bar->vol, sc);
	gtk_box_append(GTK_BOX(right), bar->vol);

	gtk_box_append(GTK_BOX(right), control_center(&bar->cc));

	bar->clock = gtk_label_new("");
	gtk_widget_add_css_class(bar->clock, "clock");
	gtk_box_append(GTK_BOX(right), bar->clock);
	gtk_center_box_set_end_widget(GTK_CENTER_BOX(center), right);

	gtk_window_set_child(GTK_WINDOW(bar->window), center);
	gtk_window_present(GTK_WINDOW(bar->window));
	return bar;
}

static gboolean open_for_test(gpointer what)
{
	Bar *bar = g_ptr_array_index(bars, 0);
	/* no click happened, so no grab: the compositor would refuse one */
	if (g_str_equal(what, "cc")) {
		gtk_popover_set_autohide(GTK_POPOVER(bar->cc.pop), FALSE);
		gtk_popover_popup(GTK_POPOVER(bar->cc.pop));
	} else {
		gtk_popover_set_autohide(GTK_POPOVER(bar->zpop), FALSE);
		gtk_popover_popup(GTK_POPOVER(bar->zpop));
	}
	g_free(what);
	return G_SOURCE_REMOVE;
}

static void activate(GtkApplication *app, gpointer data)
{
	(void)data;
	if (bars)
		return;
	zx_theme_init();
	bars = g_ptr_array_new();
	GListModel *monitors = gdk_display_get_monitors(gdk_display_get_default());
	for (guint i = 0; i < g_list_model_get_n_items(monitors); i++) {
		g_autoptr(GdkMonitor) m = g_list_model_get_item(monitors, i);
		g_ptr_array_add(bars, bar_new(app, m));
	}
	tick_clock(NULL);
	tick_stats(NULL);
	tick_net(NULL);
	tick_vol(NULL);
	tick_bt(NULL);
	refresh_workspaces();
	refresh_app();
	g_timeout_add_seconds(10, tick_bt, NULL);
	g_timeout_add_seconds(1, tick_clock, NULL);
	g_timeout_add_seconds(5, tick_stats, NULL);
	g_timeout_add_seconds(5, tick_net, NULL);
	g_timeout_add_seconds(2, tick_vol, NULL);
	zx_sway_subscribe("[\"workspace\",\"window\"]", on_sway_event, NULL);
	/* ZURBAX_BAR_OPEN=menu|cc opens one at start (for screenshots) */
	const char *open = g_getenv("ZURBAX_BAR_OPEN");
	if (open && bars->len)
		g_timeout_add(1200, open_for_test, g_strdup(open));
	g_printerr("zurbax-bar: ready (%u monitor%s)\n", bars->len, bars->len == 1 ? "" : "s");
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Bar", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	return g_application_run(G_APPLICATION(app), argc, argv);
}
