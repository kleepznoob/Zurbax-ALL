/* zurbax-setup: first-boot setup for Zurbax OS.
 *
 * Welcome and network → theme → apps and tools → AI agents → done.
 * Picked apps (Flathub) and agents install in the background through
 * zurbax-install-queue, which posts a notification for each one.
 *
 *   zurbax-setup           the whole setup (runs once, at first login)
 *   zurbax-setup --apps    only the app and agent picker */
#include "zx.h"

#include <string.h>

typedef struct {
	const char *id;   /* Flathub app ID, or "agent:<name>" */
	const char *name;
	const char *desc;
	gboolean on;      /* ticked by default */
} Pick;

static const Pick DEV[] = {
	{ "dev.zed.Zed", "Zed", "Fast editor with AI built in" },
	{ "com.jetbrains.IntelliJ-IDEA-Community", "IntelliJ IDEA", "Java and Kotlin IDE" },
	{ "com.jetbrains.PyCharm-Community", "PyCharm", "Python IDE" },
	{ "com.google.AndroidStudio", "Android Studio", "Android apps" },
	{ "io.dbeaver.DBeaverCommunity", "DBeaver", "Databases: SQL, Postgres, MySQL…" },
	{ "com.getpostman.Postman", "Postman", "Test HTTP APIs" },
	{ "com.usebruno.Bruno", "Bruno", "Open-source API client" },
	{ "io.github.shiftey.Desktop", "GitHub Desktop", "Git with a GUI" },
	{ "org.gnome.meld", "Meld", "Compare files and folders" },
	{ "org.godotengine.Godot", "Godot", "Game engine" },
	{ "org.wireshark.Wireshark", "Wireshark", "Network traffic" },
	{ "io.podman_desktop.PodmanDesktop", "Podman Desktop", "Containers with a GUI" },
};
static const Pick DAILY[] = {
	{ "md.obsidian.Obsidian", "Obsidian", "Notes in Markdown", TRUE },
	{ "com.discordapp.Discord", "Discord", "Voice and text chat" },
	{ "com.slack.Slack", "Slack", "Team chat" },
	{ "org.telegram.desktop", "Telegram", "Messaging" },
	{ "org.mozilla.Thunderbird", "Thunderbird", "Email" },
	{ "com.google.Chrome", "Google Chrome", "Browser" },
	{ "com.brave.Browser", "Brave", "Browser" },
	{ "org.libreoffice.LibreOffice", "LibreOffice", "Documents, spreadsheets, slides" },
	{ "org.videolan.VLC", "VLC", "Video and music", TRUE },
	{ "com.obsproject.Studio", "OBS Studio", "Record and stream" },
	{ "org.gimp.GIMP", "GIMP", "Images" },
	{ "org.inkscape.Inkscape", "Inkscape", "Vector graphics" },
	{ "org.blender.Blender", "Blender", "3D" },
	{ "com.spotify.Client", "Spotify", "Music" },
	{ "com.valvesoftware.Steam", "Steam", "Games" },
	{ "com.heroicgameslauncher.hgl", "Heroic", "Epic Games and GOG" },
};
static const Pick AGENTS[] = {
	{ "agent:claude", "Claude Code", "Anthropic's coding agent", TRUE },
	{ "agent:codex", "Codex CLI", "OpenAI's coding agent" },
	{ "agent:gemini", "Gemini CLI", "Google's coding agent" },
	{ "agent:opencode", "opencode", "Open-source agent for any model" },
	{ "agent:ollama", "Ollama", "Run models locally (large download)" },
};

static GtkWidget *win, *stack, *back_btn, *next_btn, *net_label;
static GPtrArray *checks; /* GtkCheckButton*, data "id" */
static gboolean apps_only;

/* --------------------------------------------------------- page helpers */

static GtkWidget *page(const char *title, const char *subtitle)
{
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 10);
	gtk_widget_add_css_class(box, "zx-page");
	GtkWidget *t = gtk_label_new(title);
	gtk_widget_add_css_class(t, "zx-title");
	gtk_label_set_xalign(GTK_LABEL(t), 0);
	gtk_box_append(GTK_BOX(box), t);
	if (subtitle) {
		GtkWidget *s = gtk_label_new(subtitle);
		gtk_widget_add_css_class(s, "zx-sub");
		gtk_label_set_xalign(GTK_LABEL(s), 0);
		gtk_label_set_wrap(GTK_LABEL(s), TRUE);
		gtk_box_append(GTK_BOX(box), s);
	}
	return box;
}

static void add_group(GtkWidget *box, const char *heading, const Pick *picks, guint n)
{
	GtkWidget *h = gtk_label_new(heading);
	gtk_widget_add_css_class(h, "zx-heading");
	gtk_label_set_xalign(GTK_LABEL(h), 0);
	gtk_box_append(GTK_BOX(box), h);
	GtkWidget *flow = gtk_flow_box_new();
	gtk_flow_box_set_selection_mode(GTK_FLOW_BOX(flow), GTK_SELECTION_NONE);
	gtk_flow_box_set_max_children_per_line(GTK_FLOW_BOX(flow), 3);
	gtk_flow_box_set_min_children_per_line(GTK_FLOW_BOX(flow), 2);
	gtk_flow_box_set_homogeneous(GTK_FLOW_BOX(flow), TRUE);
	gtk_flow_box_set_column_spacing(GTK_FLOW_BOX(flow), 8);
	gtk_flow_box_set_row_spacing(GTK_FLOW_BOX(flow), 8);
	for (guint i = 0; i < n; i++) {
		GtkWidget *cb = gtk_check_button_new();
		GtkWidget *lbl = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
		GtkWidget *name = gtk_label_new(picks[i].name);
		gtk_widget_add_css_class(name, "zx-name");
		gtk_label_set_xalign(GTK_LABEL(name), 0);
		GtkWidget *desc = gtk_label_new(picks[i].desc);
		gtk_widget_add_css_class(desc, "zx-desc");
		gtk_label_set_xalign(GTK_LABEL(desc), 0);
		gtk_label_set_ellipsize(GTK_LABEL(desc), PANGO_ELLIPSIZE_END);
		gtk_box_append(GTK_BOX(lbl), name);
		gtk_box_append(GTK_BOX(lbl), desc);
		gtk_check_button_set_child(GTK_CHECK_BUTTON(cb), lbl);
		gtk_check_button_set_active(GTK_CHECK_BUTTON(cb), picks[i].on);
		gtk_widget_add_css_class(cb, "zx-pick");
		g_object_set_data(G_OBJECT(cb), "id", (gpointer)picks[i].id);
		g_ptr_array_add(checks, cb);
		gtk_flow_box_append(GTK_FLOW_BOX(flow), cb);
	}
	gtk_box_append(GTK_BOX(box), flow);
}

static GtkWidget *scrolled(GtkWidget *child)
{
	GtkWidget *s = gtk_scrolled_window_new();
	gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(s), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
	gtk_widget_set_vexpand(s, TRUE);
	gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(s), child);
	return s;
}

/* ---------------------------------------------------------------- pages */

static void update_network(void)
{
	GNetworkMonitor *m = g_network_monitor_get_default();
	GNetworkConnectivity c = g_network_monitor_get_connectivity(m);
	gboolean ok = c == G_NETWORK_CONNECTIVITY_FULL;
	gtk_label_set_text(GTK_LABEL(net_label), ok ? "● Connected to the internet"
					     : "○ Not connected. Apps and agents need the internet.");
	gtk_widget_remove_css_class(net_label, ok ? "bad" : "good");
	gtk_widget_add_css_class(net_label, ok ? "good" : "bad");
}

static void open_network(GtkButton *b, gpointer d)
{
	(void)b; (void)d;
	zx_spawn("foot --title Network nmtui");
}

static GtkWidget *page_welcome(void)
{
	GtkWidget *p = page("Welcome to Zurbax OS", "A workstation for building things: VS Code, git, compilers, containers and AI coding agents are ready. Let's set up the rest; it takes a minute.");
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 12);
	net_label = gtk_label_new("");
	gtk_widget_add_css_class(net_label, "zx-net");
	gtk_box_append(GTK_BOX(row), net_label);
	GtkWidget *btn = gtk_button_new_with_label("Network settings");
	g_signal_connect(btn, "clicked", G_CALLBACK(open_network), NULL);
	gtk_box_append(GTK_BOX(row), btn);
	gtk_box_append(GTK_BOX(p), row);
	GtkWidget *ready = gtk_label_new(
		"Already installed\n"
		"  VS Code · Neovim · git · GitHub CLI · gcc / clang · Python · Node.js · Go · Rust\n"
		"  Podman (docker) · Distrobox · tmux · ripgrep · fzf · btop · Firefox");
	gtk_widget_add_css_class(ready, "zx-mono");
	gtk_label_set_xalign(GTK_LABEL(ready), 0);
	gtk_box_append(GTK_BOX(p), ready);
	update_network();
	g_signal_connect(g_network_monitor_get_default(), "notify::connectivity", G_CALLBACK(update_network), NULL);
	return p;
}

static void theme_clicked(GtkButton *b, gpointer name)
{
	(void)b;
	g_autofree char *cmd = g_strdup_printf("zurbax-theme set %s", (const char *)name);
	zx_spawn(cmd);
}

static GtkWidget *page_theme(void)
{
	GtkWidget *p = page("Pick a theme", "Bar, launcher, windows and terminal change together. Change it any time with Super+Ctrl+T.");
	const char *themes[][3] = {
		{ "zurbax", "Zurbax", "#000000 #f2f2f2 #e5302a" },
		{ "tokyo-night", "Tokyo Night", "#1a1b26 #c0caf5 #7aa2f7" },
		{ "catppuccin", "Catppuccin", "#1e1e2e #cdd6f4 #cba6f7" },
		{ "gruvbox", "Gruvbox", "#282828 #ebdbb2 #fe8019" },
		{ "nord", "Nord", "#2e3440 #eceff4 #88c0d0" },
	};
	GtkWidget *flow = gtk_flow_box_new();
	gtk_flow_box_set_selection_mode(GTK_FLOW_BOX(flow), GTK_SELECTION_NONE);
	gtk_flow_box_set_max_children_per_line(GTK_FLOW_BOX(flow), 5);
	gtk_flow_box_set_column_spacing(GTK_FLOW_BOX(flow), 10);
	for (guint i = 0; i < G_N_ELEMENTS(themes); i++) {
		GtkWidget *b = gtk_button_new();
		gtk_widget_add_css_class(b, "zx-theme");
		GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 8);
		GtkWidget *sw = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
		g_auto(GStrv) cols = g_strsplit(themes[i][2], " ", 3);
		for (int c = 0; c < 3; c++) {
			GtkWidget *chip = gtk_label_new(" ");
			gtk_widget_set_size_request(chip, 36, 44);
			g_autofree char *css = g_strdup_printf("label { background: %s; }", cols[c]);
			GtkCssProvider *prov = gtk_css_provider_new();
			gtk_css_provider_load_from_data(prov, css, -1);
			gtk_style_context_add_provider(gtk_widget_get_style_context(chip), GTK_STYLE_PROVIDER(prov), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION + 1);
			g_object_unref(prov);
			gtk_box_append(GTK_BOX(sw), chip);
		}
		gtk_box_append(GTK_BOX(box), sw);
		gtk_box_append(GTK_BOX(box), gtk_label_new(themes[i][1]));
		gtk_button_set_child(GTK_BUTTON(b), box);
		g_signal_connect(b, "clicked", G_CALLBACK(theme_clicked), (gpointer)themes[i][0]);
		gtk_flow_box_append(GTK_FLOW_BOX(flow), b);
	}
	gtk_box_append(GTK_BOX(p), flow);
	return p;
}

static GtkWidget *page_apps(void)
{
	GtkWidget *p = page("Apps and tools", "From Flathub. They install in the background after setup; you'll get a notification for each.");
	GtkWidget *inner = gtk_box_new(GTK_ORIENTATION_VERTICAL, 8);
	add_group(inner, "Development", DEV, G_N_ELEMENTS(DEV));
	add_group(inner, "Everyday", DAILY, G_N_ELEMENTS(DAILY));
	gtk_box_append(GTK_BOX(p), scrolled(inner));
	return p;
}

static GtkWidget *page_agents(void)
{
	GtkWidget *p = page("AI agents", "Coding agents that work in your terminal and projects. Super+A opens your default agent; type ? in the launcher to ask it something. Each one signs in with your own account the first time.");
	add_group(p, "Agents", AGENTS, G_N_ELEMENTS(AGENTS));
	return p;
}

static GtkWidget *page_done(void)
{
	GtkWidget *p = page("You're set", NULL);
	GtkWidget *keys = gtk_label_new(
		"Super + Space      apps and commands\n"
		"Super + Return     terminal\n"
		"Super + C          VS Code\n"
		"Super + B          browser\n"
		"Super + A          AI agent\n"
		"Super + 1 … 9      workspaces\n"
		"Super + K          all shortcuts\n"
		"Super + Escape     lock, log out, shut down");
	gtk_widget_add_css_class(keys, "zx-mono");
	gtk_label_set_xalign(GTK_LABEL(keys), 0);
	gtk_box_append(GTK_BOX(p), keys);
	return p;
}

/* ----------------------------------------------------------- navigation */

static void start_installs(void)
{
	g_autoptr(GString) list = g_string_new("");
	for (guint i = 0; i < checks->len; i++) {
		GtkWidget *cb = g_ptr_array_index(checks, i);
		if (!gtk_check_button_get_active(GTK_CHECK_BUTTON(cb)))
			continue;
		const char *id = g_object_get_data(G_OBJECT(cb), "id");
		if (g_str_has_prefix(id, "agent:"))
			g_string_append_printf(list, "agent %s\n", id + 6);
		else
			g_string_append_printf(list, "flatpak %s\n", id);
	}
	if (!list->len)
		return;
	g_autofree char *dir = g_build_filename(g_get_user_cache_dir(), "zurbax", NULL);
	g_mkdir_with_parents(dir, 0755);
	g_autofree char *path = g_build_filename(dir, "install-queue", NULL);
	/* append: a second run of the picker adds to a queue that's still going */
	FILE *f = fopen(path, "a");
	if (f) {
		fputs(list->str, f);
		fclose(f);
	}
	zx_spawn("systemd-run --user --collect --unit=zurbax-install-queue zurbax-install-queue 2>/dev/null || setsid zurbax-install-queue >/dev/null 2>&1 &");
}

static void finish(void)
{
	start_installs();
	if (!apps_only) {
		g_autofree char *done = zx_config_path("setup-done");
		g_autofree char *dir = g_path_get_dirname(done);
		g_mkdir_with_parents(dir, 0755);
		g_file_set_contents(done, "1\n", -1, NULL);
	}
	gtk_window_destroy(GTK_WINDOW(win));
}

static void update_buttons(void)
{
	const char *name = gtk_stack_get_visible_child_name(GTK_STACK(stack));
	gboolean first = g_str_equal(name, apps_only ? "apps" : "welcome");
	gboolean last = g_str_equal(name, "done") || (apps_only && g_str_equal(name, "agents"));
	gtk_widget_set_visible(back_btn, !first);
	gtk_button_set_label(GTK_BUTTON(next_btn), last ? (apps_only ? "Install" : "Start") : "Next");
}

static const char *ORDER[] = { "welcome", "theme", "apps", "agents", "done" };

static void go(int delta)
{
	const char *name = gtk_stack_get_visible_child_name(GTK_STACK(stack));
	guint i = 0;
	while (i < G_N_ELEMENTS(ORDER) && !g_str_equal(ORDER[i], name))
		i++;
	int j = (int)i + delta;
	if (apps_only && j > 3) {
		finish();
		return;
	}
	if (j >= (int)G_N_ELEMENTS(ORDER)) {
		finish();
		return;
	}
	if (j < 0)
		return;
	gtk_stack_set_visible_child_name(GTK_STACK(stack), ORDER[j]);
	update_buttons();
}

static void next_clicked(GtkButton *b, gpointer d) { (void)b; (void)d; go(1); }
static void back_clicked(GtkButton *b, gpointer d) { (void)b; (void)d; go(-1); }

static void activate(GtkApplication *app, gpointer data)
{
	(void)data;
	if (win) {
		gtk_window_present(GTK_WINDOW(win));
		return;
	}
	zx_theme_init();
	checks = g_ptr_array_new();
	win = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(win), "Zurbax Setup");
	gtk_widget_add_css_class(win, "zx-setup");
	gtk_window_set_default_size(GTK_WINDOW(win), 900, 620);

	GtkWidget *root = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	GtkWidget *brand = gtk_label_new("ZURBAX");
	gtk_widget_add_css_class(brand, "zx-brand");
	gtk_label_set_xalign(GTK_LABEL(brand), 0);
	gtk_box_append(GTK_BOX(root), brand);

	stack = gtk_stack_new();
	gtk_stack_set_transition_type(GTK_STACK(stack), GTK_STACK_TRANSITION_TYPE_SLIDE_LEFT_RIGHT);
	gtk_widget_set_vexpand(stack, TRUE);
	if (!apps_only) {
		gtk_stack_add_named(GTK_STACK(stack), page_welcome(), "welcome");
		gtk_stack_add_named(GTK_STACK(stack), page_theme(), "theme");
	}
	gtk_stack_add_named(GTK_STACK(stack), page_apps(), "apps");
	gtk_stack_add_named(GTK_STACK(stack), page_agents(), "agents");
	if (!apps_only)
		gtk_stack_add_named(GTK_STACK(stack), page_done(), "done");
	gtk_box_append(GTK_BOX(root), stack);

	GtkWidget *foot = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 8);
	gtk_widget_add_css_class(foot, "zx-foot");
	back_btn = gtk_button_new_with_label("Back");
	g_signal_connect(back_btn, "clicked", G_CALLBACK(back_clicked), NULL);
	GtkWidget *spacer = gtk_label_new("");
	gtk_widget_set_hexpand(spacer, TRUE);
	next_btn = gtk_button_new_with_label("Next");
	gtk_widget_add_css_class(next_btn, "suggested-action");
	g_signal_connect(next_btn, "clicked", G_CALLBACK(next_clicked), NULL);
	gtk_box_append(GTK_BOX(foot), back_btn);
	gtk_box_append(GTK_BOX(foot), spacer);
	gtk_box_append(GTK_BOX(foot), next_btn);
	gtk_box_append(GTK_BOX(root), foot);

	gtk_window_set_child(GTK_WINDOW(win), root);
	update_buttons();
	gtk_window_present(GTK_WINDOW(win));
	g_printerr("zurbax-setup: ready\n");
}

int main(int argc, char **argv)
{
	for (int i = 1; i < argc; i++)
		if (g_str_equal(argv[i], "--apps"))
			apps_only = TRUE;
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Setup", G_APPLICATION_NON_UNIQUE);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	char *args[] = { argv[0], NULL };
	return g_application_run(G_APPLICATION(app), 1, args);
}
