/* zurbax-launcher: search apps and commands, run things, ask the AI agent.
 *
 *   zurbax-launcher                 apps, actions and settings
 *   zurbax-launcher --mode power    lock, log out, restart, shut down
 *   zurbax-launcher --mode themes   colour themes
 *   zurbax-launcher --mode keys     keyboard shortcuts
 *   zurbax-launcher --mode agents   AI coding agents
 *   zurbax-launcher --daemon        start hidden (at login)
 *
 * Typing "> cmd" runs cmd in a terminal; "? question" asks the AI agent.
 * One instance: running it again toggles the open launcher. */
#include "zx.h"

#include <gio/gdesktopappinfo.h>
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

typedef enum { KIND_APP, KIND_CMD, KIND_INFO } Kind;

typedef struct {
	char *name, *desc, *icon, *cmd, *keywords;
	GAppInfo *app; /* KIND_APP */
	Kind kind;
	gboolean terminal; /* KIND_CMD: run in a terminal */
	int score;
} Item;

static GtkWidget *window, *entry, *list, *hint;
static GPtrArray *items;    /* all items of the current mode */
static GPtrArray *shown;    /* filtered and sorted, rows of `list` */
static char *mode;

static void item_free(gpointer p)
{
	Item *it = p;
	g_free(it->name); g_free(it->desc); g_free(it->icon); g_free(it->cmd); g_free(it->keywords);
	g_clear_object(&it->app);
	g_free(it);
}

static Item *add(const char *name, const char *desc, const char *icon, const char *cmd, gboolean terminal, const char *keywords)
{
	Item *it = g_new0(Item, 1);
	it->name = g_strdup(name);
	it->desc = g_strdup(desc ? desc : "");
	it->icon = g_strdup(icon ? icon : "system-run-symbolic");
	it->cmd = g_strdup(cmd);
	it->kind = cmd ? KIND_CMD : KIND_INFO;
	it->terminal = terminal;
	it->keywords = g_strdup(keywords ? keywords : "");
	g_ptr_array_add(items, it);
	return it;
}

/* --------------------------------------------------------------- modes */

static void load_power(void)
{
	add("Lock", "Lock the screen", "system-lock-screen-symbolic", "swaylock -f", FALSE, "lock");
	add("Suspend", "Sleep, keep everything open", "media-playback-pause-symbolic", "systemctl suspend", FALSE, "sleep");
	add("Log out", "End the session", "system-log-out-symbolic", "zurbax-logout", FALSE, "logout exit");
	add("Zurbax doctor", "Check graphics driver, sound, network and disk", "utilities-system-monitor-symbolic",
	    "foot --title 'Zurbax doctor' sh -c 'zurbax-doctor; printf \"\\nPress Enter to close. \"; read x'", FALSE,
	    "doctor drivers driver nvidia gpu graphics diagnostics problem help");
	add("Restart", "Reboot the computer", "system-reboot-symbolic", "systemctl reboot", FALSE, "reboot");
	add("Shut down", "Power off", "system-shutdown-symbolic", "systemctl poweroff", FALSE, "poweroff shutdown");
}

static void load_themes(void)
{
	const char *themes[][2] = {
		{ "zurbax", "Zurbax: black and white, one red accent" },
		{ "tokyo-night", "Tokyo Night: deep blue with neon" },
		{ "catppuccin", "Catppuccin Mocha: soft pastels" },
		{ "gruvbox", "Gruvbox: warm retro" },
		{ "nord", "Nord: cool arctic blue" },
	};
	for (guint i = 0; i < G_N_ELEMENTS(themes); i++) {
		g_autofree char *cmd = g_strdup_printf("zurbax-theme set %s", themes[i][0]);
		add(themes[i][0], themes[i][1], "applications-graphics-symbolic", cmd, FALSE, "theme colour color");
	}
}

static const char *const KEYS[][2] = {
	{ "Super + Space", "Apps and commands" },     { "Super + G", "Launchpad" },
	{ "Super + Return", "Terminal" },             { "Super + B", "Browser" },
	{ "Super + C", "VS Code" },                   { "Super + E", "Files" },
	{ "Super + N", "Neovim" },                    { "Super + A", "AI agent" },
	{ "Super + T", "System monitor (btop)" },     { "Super + Q / Super + W", "Close window" },
	{ "Super + M", "Minimize window" },           { "Super + F / F11", "Full screen" },
	{ "Super + Left / Right", "Snap to half the screen" }, { "Super + Up / Down", "Maximize / restore" },
	{ "Super + Tab", "All windows" },             { "Super + S", "All Spaces" },
	{ "Alt + Tab", "Switch windows" },            { "Super + D", "Show the desktop" },
	{ "Super + 1 … 5", "Go to Space" },           { "Super + Shift + 1 … 5", "Move window to Space" },
	{ "Super + Ctrl + Left / Right", "Previous / next Space" }, { "Super + drag", "Move a window" },
	{ "Super + right-drag", "Resize a window" },  { "Super + Shift + T", "Keep window on top" },
	{ "Super + Ctrl + T", "Change theme" },       { "Super + K", "These shortcuts" },
	{ "Super + Escape", "Lock, log out, restart, shut down" }, { "Super + Ctrl + L", "Lock" },
	{ "Print", "Screenshot of a region" },        { "Shift + Print", "Screenshot of the screen" },
	{ "Super + Shift + R", "Record the screen (again to stop)" },
};

static void load_keys(void)
{
	for (guint i = 0; i < G_N_ELEMENTS(KEYS); i++)
		add(KEYS[i][1], KEYS[i][0], "input-keyboard-symbolic", NULL, FALSE, "key shortcut");
}

static void load_agents(void)
{
	add("Claude Code", "Anthropic's coding agent in your terminal", "utilities-terminal-symbolic", "zurbax-agent claude", FALSE, "ai agent anthropic");
	add("Codex", "OpenAI's coding agent", "utilities-terminal-symbolic", "zurbax-agent codex", FALSE, "ai agent openai");
	add("Gemini CLI", "Google's coding agent", "utilities-terminal-symbolic", "zurbax-agent gemini", FALSE, "ai agent google");
	add("opencode", "Open-source agent, any model", "utilities-terminal-symbolic", "zurbax-agent opencode", FALSE, "ai agent");
	add("Ollama", "Run models on this computer", "utilities-terminal-symbolic", "zurbax-agent ollama", FALSE, "ai local llm model");
	add("Default agent", "Choose which agent Super+A opens", "preferences-system-symbolic", "zurbax-agent choose", FALSE, "ai default");
}

static void load_apps(void)
{
	/* actions first: they win ties with apps */
	add("Terminal", "foot", "utilities-terminal-symbolic", "foot", FALSE, "shell console");
	add("AI agent", "Your default coding agent (Super+A)", "utilities-terminal-symbolic", "zurbax-agent", FALSE, "ai claude codex gemini");
	add("Wi-Fi and network", "Connect to a network", "network-wireless-symbolic", "nmtui", TRUE, "wifi network internet settings");
	add("Sound", "Outputs, inputs, volume", "audio-speakers-symbolic", "pavucontrol", FALSE, "audio volume settings");
	add("Bluetooth", "Pair devices", "bluetooth-symbolic", "bluetoothctl", TRUE, "settings");
	add("Displays", "Monitors, resolution, scale", "video-display-symbolic", "wdisplays", FALSE, "monitor screen settings");
	add("Change theme", "Colour themes", "applications-graphics-symbolic", "zurbax-launcher --mode themes", FALSE, "theme colour settings");
	add("Keyboard shortcuts", "Every shortcut", "input-keyboard-symbolic", "zurbax-launcher --mode keys", FALSE, "keys help");
	add("Install apps", "First-boot app and tool picker", "system-software-install-symbolic", "zurbax-setup --apps", FALSE, "store flatpak");
	add("Update", "Check for system and app updates", "software-update-available-symbolic", "zurbax-update", TRUE, "upgrade");
	add("Screenshot", "Region to clipboard and ~/Pictures", "camera-photo-symbolic", "zurbax-screenshot region", FALSE, "capture");
	add("Lock", "Lock the screen", "system-lock-screen-symbolic", "swaylock -f", FALSE, "power");
	add("Power", "Log out, restart, shut down", "system-shutdown-symbolic", "zurbax-launcher --mode power", FALSE, "shutdown reboot logout");

	GList *all = g_app_info_get_all();
	for (GList *l = all; l; l = l->next) {
		GAppInfo *a = l->data;
		if (!g_app_info_should_show(a))
			continue;
		Item *it = g_new0(Item, 1);
		it->kind = KIND_APP;
		it->app = g_object_ref(a);
		it->name = g_strdup(g_app_info_get_display_name(a));
		it->desc = g_strdup(g_app_info_get_description(a) ? g_app_info_get_description(a) : "");
		const char *const *kw = G_IS_DESKTOP_APP_INFO(a) ? g_desktop_app_info_get_keywords(G_DESKTOP_APP_INFO(a)) : NULL;
		it->keywords = kw ? g_strjoinv(" ", (char **)kw) : g_strdup("");
		g_ptr_array_add(items, it);
	}
	g_list_free_full(all, g_object_unref);
}

static void load_mode(const char *m)
{
	g_free(mode);
	mode = g_strdup(m ? m : "apps");
	if (items)
		g_ptr_array_unref(items);
	items = g_ptr_array_new_with_free_func(item_free);
	if (g_str_equal(mode, "power")) load_power();
	else if (g_str_equal(mode, "themes")) load_themes();
	else if (g_str_equal(mode, "keys")) load_keys();
	else if (g_str_equal(mode, "agents")) load_agents();
	else load_apps();
}

/* --------------------------------------------------------- matching */

/* Higher is better; -1 = no match. Prefix > word start > substring > in order. */
static int score(const char *hay, const char *needle)
{
	if (!*needle)
		return 1;
	g_autofree char *h = g_utf8_casefold(hay, -1), *n = g_utf8_casefold(needle, -1);
	if (g_str_has_prefix(h, n))
		return 1000 - (int)strlen(h);
	const char *p = strstr(h, n);
	if (p) {
		gboolean word = p == h || p[-1] == ' ' || p[-1] == '-' || p[-1] == '.';
		return (word ? 700 : 500) - (int)(p - h);
	}
	/* letters in order ("vsc" finds "Visual Studio Code") */
	const char *q = h;
	int gaps = 0;
	for (const char *c = n; *c; c++) {
		const char *f = strchr(q, *c);
		if (!f)
			return -1;
		gaps += (int)(f - q);
		q = f + 1;
	}
	return 200 - gaps;
}

static gint by_score(gconstpointer a, gconstpointer b)
{
	const Item *x = *(Item **)a, *y = *(Item **)b;
	if (x->score != y->score)
		return y->score - x->score;
	return g_utf8_collate(x->name, y->name);
}

static GtkWidget *row_for(Item *it)
{
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 12);
	gtk_widget_add_css_class(row, "zx-row");
	GtkWidget *img;
	if (it->app && g_app_info_get_icon(it->app))
		img = gtk_image_new_from_gicon(g_app_info_get_icon(it->app));
	else
		img = gtk_image_new_from_icon_name(it->icon ? it->icon : "application-x-executable-symbolic");
	gtk_image_set_pixel_size(GTK_IMAGE(img), 28);
	gtk_box_append(GTK_BOX(row), img);
	GtkWidget *text = gtk_box_new(GTK_ORIENTATION_VERTICAL, 1);
	GtkWidget *name = gtk_label_new(it->name);
	gtk_widget_add_css_class(name, "zx-name");
	gtk_label_set_xalign(GTK_LABEL(name), 0);
	gtk_label_set_ellipsize(GTK_LABEL(name), PANGO_ELLIPSIZE_END);
	gtk_box_append(GTK_BOX(text), name);
	if (it->desc && *it->desc) {
		GtkWidget *desc = gtk_label_new(it->desc);
		gtk_widget_add_css_class(desc, "zx-desc");
		gtk_label_set_xalign(GTK_LABEL(desc), 0);
		gtk_label_set_ellipsize(GTK_LABEL(desc), PANGO_ELLIPSIZE_END);
		gtk_box_append(GTK_BOX(text), desc);
	}
	gtk_widget_set_hexpand(text, TRUE);
	gtk_box_append(GTK_BOX(row), text);
	return row;
}

static void refilter(void)
{
	const char *q = gtk_editable_get_text(GTK_EDITABLE(entry));
	while (*q == ' ')
		q++;
	if (shown)
		g_ptr_array_unref(shown);
	shown = g_ptr_array_new();

	GtkWidget *c;
	while ((c = gtk_widget_get_first_child(list)))
		gtk_list_box_remove(GTK_LIST_BOX(list), c);

	/* "> command" and "? question" make a single row */
	static Item special;
	if (q[0] == '>' || q[0] == '?') {
		const char *rest = q + 1;
		while (*rest == ' ')
			rest++;
		g_free(special.name); g_free(special.desc); g_free(special.cmd); g_free(special.icon);
		special.kind = KIND_CMD;
		special.terminal = q[0] == '>';
		if (q[0] == '>') {
			special.name = g_strdup_printf("Run: %s", *rest ? rest : "…");
			special.desc = g_strdup("In a terminal");
			special.cmd = *rest ? g_strdup(rest) : NULL;
			special.icon = g_strdup("utilities-terminal-symbolic");
		} else {
			g_autofree char *qq = g_shell_quote(rest);
			special.name = g_strdup_printf("Ask: %s", *rest ? rest : "…");
			special.desc = g_strdup("Your default AI agent, in a terminal");
			special.cmd = *rest ? g_strdup_printf("zurbax-agent \"\" %s", qq) : NULL;
			special.icon = g_strdup("utilities-terminal-symbolic");
			special.terminal = FALSE;
		}
		g_ptr_array_add(shown, &special);
	} else {
		for (guint i = 0; i < items->len; i++) {
			Item *it = g_ptr_array_index(items, i);
			int s = score(it->name, q);
			if (s < 0 && *it->keywords) {
				int k = score(it->keywords, q);
				s = k >= 0 ? k / 2 : -1;
			}
			if (s < 0 && *it->desc && strlen(q) > 2) {
				int d = score(it->desc, q);
				s = d >= 0 ? d / 3 : -1;
			}
			if (s < 0)
				continue;
			it->score = s;
			g_ptr_array_add(shown, it);
		}
		if (*q || !g_str_equal(mode, "keys"))
			g_ptr_array_sort(shown, by_score);
	}
	guint limit = MIN(shown->len, 60u);
	for (guint i = 0; i < limit; i++)
		gtk_list_box_append(GTK_LIST_BOX(list), row_for(g_ptr_array_index(shown, i)));
	g_ptr_array_set_size(shown, limit);
	GtkListBoxRow *first = gtk_list_box_get_row_at_index(GTK_LIST_BOX(list), 0);
	if (first)
		gtk_list_box_select_row(GTK_LIST_BOX(list), first);
}

/* ------------------------------------------------------------ actions */

static void hide(void)
{
	gtk_widget_set_visible(window, FALSE);
	gtk_editable_set_text(GTK_EDITABLE(entry), "");
}

static void run_item(Item *it)
{
	if (!it || it->kind == KIND_INFO)
		return;
	if (it->kind == KIND_APP) {
		g_autoptr(GAppLaunchContext) ctx = G_APP_LAUNCH_CONTEXT(gdk_display_get_app_launch_context(gdk_display_get_default()));
		g_autoptr(GError) err = NULL;
		if (!g_app_info_launch(it->app, NULL, ctx, &err))
			g_printerr("zurbax-launcher: %s\n", err->message);
	} else if (it->cmd) {
		if (it->terminal) {
			g_autofree char *line = g_strdup_printf("%s; echo; echo 'Press Enter to close'; read _", it->cmd);
			zx_spawn_in_terminal(it->name, line);
		} else {
			zx_spawn(it->cmd);
		}
	} else {
		return;
	}
	hide();
}

static void activate_selected(void)
{
	GtkListBoxRow *row = gtk_list_box_get_selected_row(GTK_LIST_BOX(list));
	if (!row || !shown)
		return;
	int i = gtk_list_box_row_get_index(row);
	if (i >= 0 && (guint)i < shown->len)
		run_item(g_ptr_array_index(shown, i));
}

static void row_activated(GtkListBox *b, GtkListBoxRow *row, gpointer data)
{
	(void)b; (void)row; (void)data;
	activate_selected();
}

static void move_selection(int delta)
{
	GtkListBoxRow *row = gtk_list_box_get_selected_row(GTK_LIST_BOX(list));
	int i = row ? gtk_list_box_row_get_index(row) + delta : 0;
	GtkListBoxRow *next = gtk_list_box_get_row_at_index(GTK_LIST_BOX(list), MAX(i, 0));
	if (next) {
		gtk_list_box_select_row(GTK_LIST_BOX(list), next);
		gtk_widget_grab_focus(entry);
		/* keep it in view */
		GtkAdjustment *adj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(gtk_widget_get_parent(gtk_widget_get_parent(list))));
		graphene_rect_t r;
		if (adj && gtk_widget_compute_bounds(GTK_WIDGET(next), list, &r)) {
			double top = gtk_adjustment_get_value(adj), page = gtk_adjustment_get_page_size(adj);
			if (r.origin.y < top)
				gtk_adjustment_set_value(adj, r.origin.y);
			else if (r.origin.y + r.size.height > top + page)
				gtk_adjustment_set_value(adj, r.origin.y + r.size.height - page);
		}
	}
}

static gboolean key_pressed(GtkEventControllerKey *c, guint key, guint code, GdkModifierType state, gpointer data)
{
	(void)c; (void)code; (void)state; (void)data;
	switch (key) {
	case GDK_KEY_Escape: hide(); return TRUE;
	case GDK_KEY_Down: case GDK_KEY_Tab: move_selection(1); return TRUE;
	case GDK_KEY_Up: case GDK_KEY_ISO_Left_Tab: move_selection(-1); return TRUE;
	case GDK_KEY_Page_Down: move_selection(8); return TRUE;
	case GDK_KEY_Page_Up: move_selection(-8); return TRUE;
	default: return FALSE;
	}
}

static void entry_activate(GtkEntry *e, gpointer data)
{
	(void)e; (void)data;
	activate_selected();
}

static void focus_left(GtkWindow *w, GParamSpec *p, gpointer data)
{
	(void)p; (void)data;
	if (!gtk_window_is_active(w) && gtk_widget_get_visible(GTK_WIDGET(w)))
		hide();
}

static const char *placeholder_for(const char *m)
{
	if (g_str_equal(m, "power")) return "Lock, log out, restart, shut down";
	if (g_str_equal(m, "themes")) return "Choose a theme";
	if (g_str_equal(m, "keys")) return "Search shortcuts";
	if (g_str_equal(m, "agents")) return "Start an AI agent";
	return "Search apps and actions   ·   > run a command   ·   ? ask the AI";
}

static void build_window(GtkApplication *app)
{
	window = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(window), "zurbax-launcher");
	gtk_widget_add_css_class(window, "zx-launcher");
	gtk_window_set_decorated(GTK_WINDOW(window), FALSE);
	gtk_window_set_default_size(GTK_WINDOW(window), 680, 460);
	gtk_window_set_hide_on_close(GTK_WINDOW(window), TRUE);
#ifdef HAVE_LAYER_SHELL
	gtk_layer_init_for_window(GTK_WINDOW(window));
	gtk_layer_set_namespace(GTK_WINDOW(window), "zurbax-launcher");
	gtk_layer_set_layer(GTK_WINDOW(window), GTK_LAYER_SHELL_LAYER_OVERLAY);
	gtk_layer_set_keyboard_mode(GTK_WINDOW(window), GTK_LAYER_SHELL_KEYBOARD_MODE_EXCLUSIVE);
	gtk_layer_set_anchor(GTK_WINDOW(window), GTK_LAYER_SHELL_EDGE_TOP, TRUE);
	gtk_layer_set_margin(GTK_WINDOW(window), GTK_LAYER_SHELL_EDGE_TOP, 160);
#endif
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(box, "zx-panel");
	entry = gtk_entry_new();
	gtk_widget_add_css_class(entry, "zx-search");
	g_signal_connect(entry, "changed", G_CALLBACK(refilter), NULL);
	g_signal_connect(entry, "activate", G_CALLBACK(entry_activate), NULL);
	gtk_box_append(GTK_BOX(box), entry);

	GtkWidget *scroll = gtk_scrolled_window_new();
	gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(scroll), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
	gtk_widget_set_vexpand(scroll, TRUE);
	gtk_widget_set_size_request(scroll, 680, 400);
	list = gtk_list_box_new();
	gtk_widget_add_css_class(list, "zx-list");
	gtk_list_box_set_activate_on_single_click(GTK_LIST_BOX(list), TRUE);
	g_signal_connect(list, "row-activated", G_CALLBACK(row_activated), NULL);
	gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(scroll), list);
	gtk_box_append(GTK_BOX(box), scroll);

	hint = gtk_label_new("↑↓ select    Enter open    Esc close");
	gtk_widget_add_css_class(hint, "zx-hint");
	gtk_box_append(GTK_BOX(box), hint);
	gtk_window_set_child(GTK_WINDOW(window), box);

	GtkEventController *keys = gtk_event_controller_key_new();
	gtk_event_controller_set_propagation_phase(keys, GTK_PHASE_CAPTURE);
	g_signal_connect(keys, "key-pressed", G_CALLBACK(key_pressed), NULL);
	gtk_widget_add_controller(window, keys);
	g_signal_connect(window, "notify::is-active", G_CALLBACK(focus_left), NULL);
}

static int command_line(GApplication *gapp, GApplicationCommandLine *cl, gpointer data)
{
	(void)data;
	int argc;
	g_auto(GStrv) argv = g_application_command_line_get_arguments(cl, &argc);
	const char *want = "apps";
	gboolean daemon = FALSE;
	for (int i = 1; i < argc; i++) {
		if (g_str_equal(argv[i], "--daemon"))
			daemon = TRUE;
		else if (g_str_equal(argv[i], "--mode") && i + 1 < argc)
			want = argv[++i];
		else if (g_str_has_prefix(argv[i], "--mode="))
			want = argv[i] + 7;
	}
	if (!window) {
		zx_theme_init();
		build_window(GTK_APPLICATION(gapp));
		if (daemon)
			return 0; /* started at login, hidden: the first open is instant */
	} else if (daemon) {
		return 0;
	} else if (gtk_widget_get_visible(window) && mode && g_str_equal(mode, want)) {
		hide(); /* pressing the shortcut again closes it */
		return 0;
	}
	load_mode(want);
	gtk_entry_set_placeholder_text(GTK_ENTRY(entry), placeholder_for(mode));
	gtk_editable_set_text(GTK_EDITABLE(entry), "");
	refilter();
	gtk_window_present(GTK_WINDOW(window));
	gtk_widget_grab_focus(entry);
	return 0;
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Launcher", G_APPLICATION_HANDLES_COMMAND_LINE);
	g_signal_connect(app, "command-line", G_CALLBACK(command_line), NULL);
	g_application_set_inactivity_timeout(G_APPLICATION(app), 0);
	g_application_hold(G_APPLICATION(app)); /* stay running: the next open is instant */
	return g_application_run(G_APPLICATION(app), argc, argv);
}
