/* zurbax-bar: the Zurbax top bar, in the spirit of Omarchy's.
 *
 * Left: the Zurbax mark (launcher) and workspaces 1-5. Centre: day and time.
 * Right: small icons for AI, Bluetooth, network, volume, CPU, battery and
 * power, with their values on hover. One bar per monitor, as a layer-shell surface that reserves its
 * space, so tiled windows sit below it. */
#include "zx.h"

#include <json-glib/json-glib.h>
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

typedef struct {
	GtkWidget *window;
	GtkWidget *workspaces;
	GtkWidget *clock;
	GtkWidget *net, *net_icon, *vol, *vol_icon, *bt, *bt_icon, *cpu, *bat, *bat_icon;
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
			GtkWidget *btn = gtk_button_new_with_label(w->name);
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

static void on_sway_event(guint32 type, const char *json, gpointer data)
{
	(void)json; (void)data;
	if (type == ZX_EVENT_WORKSPACE || type == ZX_EVENT_WINDOW)
		refresh_workspaces();
}

/* ----------------------------------------------------- clock and stats */

static gboolean tick_clock(gpointer data)
{
	(void)data;
	g_autoptr(GDateTime) now = g_date_time_new_now_local();
	g_autofree char *text = g_date_time_format(now, "%A %H:%M");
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
		gtk_widget_set_tooltip_text(w, text);
	}
}

static void set_icon_all(gsize offset, const char *icon)
{
	for (guint b = 0; b < bars->len; b++) {
		GtkWidget *w = G_STRUCT_MEMBER(GtkWidget *, g_ptr_array_index(bars, b), offset);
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
	gtk_window_set_default_size(GTK_WINDOW(bar->window), geo.width, 32);
#endif

	GtkWidget *center = gtk_center_box_new();
	gtk_widget_add_css_class(center, "zx-bar-row");

	/* left: the Zurbax mark and the workspaces */
	GtkWidget *left = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	GtkWidget *logo = gtk_button_new_with_label("Z");
	gtk_widget_add_css_class(logo, "logo");
	gtk_widget_set_focus_on_click(logo, FALSE);
	gtk_widget_set_tooltip_text(logo, "Apps and commands (Super+Space)");
	g_signal_connect(logo, "clicked", G_CALLBACK(on_spawn), (gpointer) "zurbax-launcher");
	gtk_box_append(GTK_BOX(left), logo);
	bar->workspaces = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_add_css_class(bar->workspaces, "workspaces");
	gtk_box_append(GTK_BOX(left), bar->workspaces);
	gtk_center_box_set_start_widget(GTK_CENTER_BOX(center), left);

	/* centre: day and time */
	bar->clock = gtk_label_new("");
	gtk_widget_add_css_class(bar->clock, "clock");
	gtk_center_box_set_center_widget(GTK_CENTER_BOX(center), bar->clock);

	/* right: small icons, values on hover */
	GtkWidget *right = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	GtkWidget *ai = module("ai", NULL, "AI", NULL);
	gtk_widget_set_tooltip_text(ai, "AI agents (Super+A)");
	g_signal_connect(ai, "clicked", G_CALLBACK(on_spawn), (gpointer) "zurbax-launcher --mode agents");
	gtk_box_append(GTK_BOX(right), ai);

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

	bar->cpu = module("cpu", "utilities-system-monitor-symbolic", NULL, NULL);
	g_signal_connect(bar->cpu, "clicked", G_CALLBACK(on_spawn), (gpointer) "foot --title 'System monitor' btop");
	gtk_box_append(GTK_BOX(right), bar->cpu);

	bar->bat = module("bat", "battery-good-symbolic", NULL, &bar->bat_icon);
	gtk_widget_set_visible(bar->bat, FALSE);
	gtk_box_append(GTK_BOX(right), bar->bat);

	GtkWidget *power = module("power", "system-shutdown-symbolic", NULL, NULL);
	gtk_widget_set_tooltip_text(power, "Lock, log out, restart, shut down (Super+Escape)");
	g_signal_connect(power, "clicked", G_CALLBACK(on_spawn), (gpointer) "zurbax-launcher --mode power");
	gtk_box_append(GTK_BOX(right), power);
	gtk_center_box_set_end_widget(GTK_CENTER_BOX(center), right);

	gtk_window_set_child(GTK_WINDOW(bar->window), center);
	gtk_window_present(GTK_WINDOW(bar->window));
	return bar;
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
	g_timeout_add_seconds(10, tick_bt, NULL);
	g_timeout_add_seconds(1, tick_clock, NULL);
	g_timeout_add_seconds(2, tick_stats, NULL);
	g_timeout_add_seconds(5, tick_net, NULL);
	g_timeout_add_seconds(2, tick_vol, NULL);
	zx_sway_subscribe("[\"workspace\",\"window\"]", on_sway_event, NULL);
	g_printerr("zurbax-bar: ready (%u monitor%s)\n", bars->len, bars->len == 1 ? "" : "s");
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Bar", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	return g_application_run(G_APPLICATION(app), argc, argv);
}
