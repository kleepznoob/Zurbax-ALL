/* zurbax-installer: the Zurbax OS installer.
 *
 * Runs on the install USB (in the installer environment, GTK 3). Steps:
 * language and keyboard → time zone → Wi-Fi → disk → account → install, with
 * the Zurbax logo filling up while it installs → restart.
 *
 * The installing itself is done by Anaconda, Fedora's install engine, with no
 * interface of its own (--cmdline) from a kickstart written here; its progress
 * messages drive the logo. The disk step erases only the disk that the user
 * picked and confirmed.
 *
 * Test mode: with an answers file (/run/install/repo/zurbax-test-answers.ini,
 * or zurbax.answers=<path> on the kernel command line) it installs with no
 * questions and powers off. */
#include <gtk/gtk.h>

#include <crypt.h>
#include <math.h>
#include <string.h>
#include <sys/random.h>
#include <sys/stat.h>

#define KS_PATH "/tmp/zurbax-install.ks"
#define LOG_PATH "/tmp/zurbax-install.log"
#define REPO "/run/install/repo"

/* ------------------------------------------------------------------ data */

typedef struct { const char *name, *locale, *keymap, *zone; } Lang;
static const Lang LANGS[] = {
	{ "English (United States)", "en_US", "us", "America/New_York" },
	{ "English (United Kingdom)", "en_GB", "gb", "Europe/London" },
	{ "Română", "ro_RO", "ro", "Europe/Bucharest" },
	{ "Deutsch", "de_DE", "de", "Europe/Berlin" },
	{ "Español", "es_ES", "es", "Europe/Madrid" },
	{ "Français", "fr_FR", "fr", "Europe/Paris" },
	{ "Italiano", "it_IT", "it", "Europe/Rome" },
	{ "Português (Brasil)", "pt_BR", "br", "America/Sao_Paulo" },
	{ "Português (Portugal)", "pt_PT", "pt", "Europe/Lisbon" },
	{ "Nederlands", "nl_NL", "nl", "Europe/Amsterdam" },
	{ "Polski", "pl_PL", "pl", "Europe/Warsaw" },
	{ "Svenska", "sv_SE", "se", "Europe/Stockholm" },
	{ "Türkçe", "tr_TR", "tr", "Europe/Istanbul" },
	{ "Українська", "uk_UA", "ua", "Europe/Kyiv" },
	{ "Русский", "ru_RU", "ru", "Europe/Moscow" },
	{ "日本語", "ja_JP", "jp", "Asia/Tokyo" },
	{ "한국어", "ko_KR", "kr", "Asia/Seoul" },
	{ "中文 (简体)", "zh_CN", "us", "Asia/Shanghai" },
};
static const char *KEYMAPS[] = { "us", "gb", "ro", "de", "es", "fr", "it", "br", "pt", "nl", "pl", "se", "tr", "ua", "ru", "jp", "kr" };

typedef struct {
	const Lang *lang;
	char *keymap, *zone, *disk, *disk_label, *fullname, *user, *password, *hostname;
	char *kernel_args;           /* test only: extra kernel arguments */
	gboolean auto_mode, poweroff, skip_mok;
} Choices;
static Choices C;

static GtkWidget *win, *stack, *back_btn, *next_btn, *steps_box;
static GtkWidget *lang_list, *keymap_combo, *zone_entry, *zone_list, *zone_preview;
static GtkWidget *wifi_list, *wifi_status, *wifi_pass, *wifi_connect_btn;
static GtkWidget *disk_list, *disk_info, *disk_confirm;
static GtkWidget *name_entry, *user_entry, *host_entry, *pass_entry, *pass2_entry, *account_msg;
static GtkWidget *logo_area, *percent_label, *status_label, *done_title, *done_text, *done_btn, *log_view;

static const char *PAGES[] = { "language", "time", "wifi", "disk", "account", "installing", "done" };
static const char *STEP_NAMES[] = { "Language", "Time", "Wi-Fi", "Disk", "Account", "Install" };

/* ------------------------------------------------------------- helpers */

static char *run_capture(const char *cmd)
{
	char *out = NULL;
	const char *argv[] = { "/bin/sh", "-c", cmd, NULL };
	if (!g_spawn_sync(NULL, (char **)argv, NULL, G_SPAWN_STDERR_TO_DEV_NULL, NULL, NULL, &out, NULL, NULL, NULL))
		return g_strdup("");
	return out ? out : g_strdup("");
}

static GtkWidget *label(const char *text, const char *css, float xalign)
{
	GtkWidget *l = gtk_label_new(text);
	if (css)
		gtk_style_context_add_class(gtk_widget_get_style_context(l), css);
	gtk_label_set_xalign(GTK_LABEL(l), xalign);
	gtk_label_set_line_wrap(GTK_LABEL(l), TRUE);
	return l;
}

static GtkWidget *page_box(const char *title, const char *subtitle)
{
	GtkWidget *b = gtk_box_new(GTK_ORIENTATION_VERTICAL, 12);
	gtk_style_context_add_class(gtk_widget_get_style_context(b), "page");
	gtk_box_pack_start(GTK_BOX(b), label(title, "title", 0), FALSE, FALSE, 0);
	if (subtitle)
		gtk_box_pack_start(GTK_BOX(b), label(subtitle, "subtitle", 0), FALSE, FALSE, 0);
	return b;
}

static GtkWidget *scrolled(GtkWidget *child, int min_height)
{
	GtkWidget *s = gtk_scrolled_window_new(NULL, NULL);
	gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(s), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
	gtk_scrolled_window_set_min_content_height(GTK_SCROLLED_WINDOW(s), min_height);
	gtk_style_context_add_class(gtk_widget_get_style_context(s), "list-frame");
	gtk_container_add(GTK_CONTAINER(s), child);
	gtk_widget_set_vexpand(s, TRUE);
	return s;
}

static GtkWidget *list_row(const char *text, const char *sub, const char *key)
{
	GtkWidget *row = gtk_list_box_row_new();
	GtkWidget *b = gtk_box_new(GTK_ORIENTATION_VERTICAL, 2);
	gtk_box_pack_start(GTK_BOX(b), label(text, "row-title", 0), FALSE, FALSE, 0);
	if (sub && *sub)
		gtk_box_pack_start(GTK_BOX(b), label(sub, "row-sub", 0), FALSE, FALSE, 0);
	gtk_container_add(GTK_CONTAINER(row), b);
	g_object_set_data_full(G_OBJECT(row), "key", g_strdup(key), g_free);
	return row;
}

static const char *row_key(GtkWidget *list)
{
	GtkListBoxRow *r = gtk_list_box_get_selected_row(GTK_LIST_BOX(list));
	return r ? g_object_get_data(G_OBJECT(r), "key") : NULL;
}

static void clear_list(GtkWidget *list)
{
	GList *kids = gtk_container_get_children(GTK_CONTAINER(list));
	for (GList *l = kids; l; l = l->next)
		gtk_widget_destroy(l->data);
	g_list_free(kids);
}

static void log_line(const char *line)
{
	g_printerr("zurbax-installer: %s\n", line);
	FILE *f = fopen(LOG_PATH, "a");
	if (f) {
		fprintf(f, "%s\n", line);
		fclose(f);
	}
}

/* ------------------------------------------------------------ language */

static void lang_selected(GtkListBox *box, GtkListBoxRow *row, gpointer d)
{
	if (!row)
		return;
	int i = GPOINTER_TO_INT(g_object_get_data(G_OBJECT(row), "index"));
	C.lang = &LANGS[i];
	for (guint k = 0; k < G_N_ELEMENTS(KEYMAPS); k++)
		if (g_str_equal(KEYMAPS[k], LANGS[i].keymap))
			gtk_combo_box_set_active(GTK_COMBO_BOX(keymap_combo), (int)k);
}

static GtkWidget *page_language(void)
{
	GtkWidget *p = page_box("Language", "The language and keyboard Zurbax OS will use.");
	lang_list = gtk_list_box_new();
	for (guint i = 0; i < G_N_ELEMENTS(LANGS); i++) {
		GtkWidget *row = list_row(LANGS[i].name, LANGS[i].locale, LANGS[i].locale);
		g_object_set_data(G_OBJECT(row), "index", GINT_TO_POINTER(i));
		gtk_container_add(GTK_CONTAINER(lang_list), row);
	}
	gtk_box_pack_start(GTK_BOX(p), scrolled(lang_list, 300), TRUE, TRUE, 0);
	GtkWidget *kb = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 12);
	gtk_box_pack_start(GTK_BOX(kb), label("Keyboard layout", "field", 0), FALSE, FALSE, 0);
	keymap_combo = gtk_combo_box_text_new();
	for (guint k = 0; k < G_N_ELEMENTS(KEYMAPS); k++)
		gtk_combo_box_text_append_text(GTK_COMBO_BOX_TEXT(keymap_combo), KEYMAPS[k]);
	gtk_box_pack_start(GTK_BOX(kb), keymap_combo, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(p), kb, FALSE, FALSE, 0);
	g_signal_connect(lang_list, "row-selected", G_CALLBACK(lang_selected), NULL);
	gtk_list_box_select_row(GTK_LIST_BOX(lang_list), gtk_list_box_get_row_at_index(GTK_LIST_BOX(lang_list), 0));
	return p;
}

/* ---------------------------------------------------------------- time */

static GPtrArray *zones;

static gint cmp_str(gconstpointer a, gconstpointer b)
{
	return g_strcmp0(*(char *const *)a, *(char *const *)b);
}

static void load_zones(void)
{
	zones = g_ptr_array_new_with_free_func(g_free);
	g_autofree char *tab = NULL;
	if (g_file_get_contents("/usr/share/zoneinfo/zone1970.tab", &tab, NULL, NULL) ||
	    g_file_get_contents("/usr/share/zoneinfo/zone.tab", &tab, NULL, NULL)) {
		g_auto(GStrv) lines = g_strsplit(tab, "\n", -1);
		for (int i = 0; lines[i]; i++) {
			if (lines[i][0] == '#' || !*lines[i])
				continue;
			g_auto(GStrv) f = g_strsplit(lines[i], "\t", 4);
			if (g_strv_length(f) >= 3)
				g_ptr_array_add(zones, g_strdup(f[2]));
		}
	}
	g_ptr_array_add(zones, g_strdup("UTC"));
	g_ptr_array_sort(zones, cmp_str);
}

static void update_zone_preview(void)
{
	if (!C.zone)
		return;
	GTimeZone *tz = g_time_zone_new_identifier(C.zone);
	if (!tz)
		tz = g_time_zone_new_utc();
	g_autoptr(GDateTime) now = g_date_time_new_now(tz);
	g_autofree char *t = g_date_time_format(now, "%H:%M, %A %d %B");
	g_autofree char *s = g_strdup_printf("%s · %s", C.zone, t);
	gtk_label_set_text(GTK_LABEL(zone_preview), s);
	g_time_zone_unref(tz);
}

static gboolean scroll_to_selected(gpointer list)
{
	/* bring the selected row into view, in the middle of the list */
	GtkListBoxRow *row = gtk_list_box_get_selected_row(GTK_LIST_BOX(list));
	GtkWidget *sw = gtk_widget_get_ancestor(list, GTK_TYPE_SCROLLED_WINDOW);
	if (row && sw) {
		GtkAllocation a;
		gtk_widget_get_allocation(GTK_WIDGET(row), &a);
		GtkAdjustment *adj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(sw));
		gtk_adjustment_set_value(adj, a.y - (gtk_adjustment_get_page_size(adj) - a.height) / 2);
	}
	return G_SOURCE_REMOVE;
}

static void zone_selected(GtkListBox *b, GtkListBoxRow *row, gpointer d)
{
	if (!row)
		return;
	g_free(C.zone);
	C.zone = g_strdup(g_object_get_data(G_OBJECT(row), "key"));
	update_zone_preview();
}

static void fill_zones(void)
{
	const char *q = gtk_entry_get_text(GTK_ENTRY(zone_entry));
	g_autofree char *qf = g_utf8_casefold(q, -1);
	clear_list(zone_list);
	GtkWidget *select = NULL;
	for (guint i = 0; i < zones->len; i++) {
		const char *z = g_ptr_array_index(zones, i);
		g_autofree char *zf = g_utf8_casefold(z, -1);
		g_autofree char *pretty = g_strdelimit(g_strdup(z), "_", ' ');
		if (*qf && !strstr(zf, qf))
			continue;
		GtkWidget *row = list_row(pretty, NULL, z);
		gtk_container_add(GTK_CONTAINER(zone_list), row);
		if (C.zone && g_str_equal(C.zone, z))
			select = row;
	}
	gtk_widget_show_all(zone_list);
	if (select) {
		gtk_list_box_select_row(GTK_LIST_BOX(zone_list), GTK_LIST_BOX_ROW(select));
		g_timeout_add(80, scroll_to_selected, zone_list);
	}
}

static GtkWidget *page_time(void)
{
	GtkWidget *p = page_box("Time zone", "Search for your city or region.");
	load_zones();
	zone_entry = gtk_search_entry_new();
	gtk_entry_set_placeholder_text(GTK_ENTRY(zone_entry), "Search, e.g. Bucharest, London, Tokyo");
	g_signal_connect(zone_entry, "search-changed", G_CALLBACK(fill_zones), NULL);
	gtk_box_pack_start(GTK_BOX(p), zone_entry, FALSE, FALSE, 0);
	zone_list = gtk_list_box_new();
	g_signal_connect(zone_list, "row-selected", G_CALLBACK(zone_selected), NULL);
	gtk_box_pack_start(GTK_BOX(p), scrolled(zone_list, 280), TRUE, TRUE, 0);
	zone_preview = label("", "preview", 0);
	gtk_box_pack_start(GTK_BOX(p), zone_preview, FALSE, FALSE, 0);
	return p;
}

/* --------------------------------------------------------------- wi-fi */

static void wifi_scan_done(GObject *src, GAsyncResult *res, gpointer d)
{
	g_autofree char *out = NULL;
	if (!g_subprocess_communicate_utf8_finish(G_SUBPROCESS(src), res, &out, NULL, NULL))
		out = NULL;
	clear_list(wifi_list);
	g_autoptr(GHashTable) seen = g_hash_table_new_full(g_str_hash, g_str_equal, g_free, NULL);
	int n = 0;
	if (out) {
		g_auto(GStrv) lines = g_strsplit(out, "\n", -1);
		for (int i = 0; lines[i]; i++) {
			/* IN-USE:SSID:SIGNAL:SECURITY, with \: inside fields */
			g_autoptr(GPtrArray) f = g_ptr_array_new_with_free_func(g_free);
			GString *cur = g_string_new("");
			for (const char *c = lines[i]; *c; c++) {
				if (*c == '\\' && c[1]) { g_string_append_c(cur, *++c); continue; }
				if (*c == ':') { g_ptr_array_add(f, g_string_free(cur, FALSE)); cur = g_string_new(""); continue; }
				g_string_append_c(cur, *c);
			}
			g_ptr_array_add(f, g_string_free(cur, FALSE));
			if (f->len < 4)
				continue;
			const char *ssid = g_ptr_array_index(f, 1);
			if (!*ssid || g_hash_table_contains(seen, ssid))
				continue;
			g_hash_table_add(seen, g_strdup(ssid));
			gboolean inuse = g_str_equal(g_ptr_array_index(f, 0), "*");
			const char *sec = g_ptr_array_index(f, 3);
			g_autofree char *sub = g_strdup_printf("%s%s%% · %s", inuse ? "Connected · " : "", (char *)g_ptr_array_index(f, 2),
							       *sec && !g_str_equal(sec, "--") ? sec : "open");
			GtkWidget *row = list_row(ssid, sub, ssid);
			g_object_set_data(G_OBJECT(row), "secure", GINT_TO_POINTER(*sec && !g_str_equal(sec, "--")));
			gtk_container_add(GTK_CONTAINER(wifi_list), row);
			n++;
		}
	}
	gtk_widget_show_all(wifi_list);
	g_autofree char *wired = run_capture("nmcli -t -f TYPE,STATE device | grep -c '^ethernet:connected'");
	gboolean cable = atoi(wired) > 0;
	gtk_label_set_text(GTK_LABEL(wifi_status), cable ? "● Connected by cable. Wi-Fi is optional."
				: n ? "Pick your network. You can also skip this; Zurbax installs without the internet."
				    : "No Wi-Fi networks found. You can skip this; Zurbax installs without the internet.");
}

static void wifi_scan(void)
{
	gtk_label_set_text(GTK_LABEL(wifi_status), "Looking for networks…");
	const char *argv[] = { "nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes", NULL };
	g_autoptr(GSubprocess) p = g_subprocess_newv(argv, G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_SILENCE, NULL);
	if (p)
		g_subprocess_communicate_utf8_async(p, NULL, NULL, wifi_scan_done, NULL);
	else
		wifi_scan_done(NULL, NULL, NULL);
}

static void wifi_connect_done(GObject *src, GAsyncResult *res, gpointer d)
{
	g_autofree char *out = NULL, *err = NULL;
	gboolean ok = g_subprocess_communicate_utf8_finish(G_SUBPROCESS(src), res, &out, &err, NULL) &&
		      g_subprocess_get_successful(G_SUBPROCESS(src));
	gtk_widget_set_sensitive(wifi_connect_btn, TRUE);
	gtk_label_set_text(GTK_LABEL(wifi_status), ok ? "● Connected." : (err && *err ? g_strstrip(err) : "Couldn't connect. Check the password."));
	if (ok)
		wifi_scan();
}

static void wifi_connect(GtkButton *b, gpointer d)
{
	const char *ssid = row_key(wifi_list);
	if (!ssid)
		return;
	const char *pw = gtk_entry_get_text(GTK_ENTRY(wifi_pass));
	g_autoptr(GSubprocess) p = NULL;
	if (*pw)
		p = g_subprocess_new(G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_PIPE, NULL,
				     "nmcli", "device", "wifi", "connect", ssid, "password", pw, NULL);
	else
		p = g_subprocess_new(G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_PIPE, NULL,
				     "nmcli", "device", "wifi", "connect", ssid, NULL);
	if (!p)
		return;
	gtk_widget_set_sensitive(wifi_connect_btn, FALSE);
	g_autofree char *msg = g_strdup_printf("Connecting to %s…", ssid);
	gtk_label_set_text(GTK_LABEL(wifi_status), msg);
	g_subprocess_communicate_utf8_async(p, NULL, NULL, wifi_connect_done, NULL);
}

static GtkWidget *page_wifi(void)
{
	GtkWidget *p = page_box("Wi-Fi", NULL);
	wifi_status = label("", "subtitle", 0);
	gtk_box_pack_start(GTK_BOX(p), wifi_status, FALSE, FALSE, 0);
	wifi_list = gtk_list_box_new();
	gtk_box_pack_start(GTK_BOX(p), scrolled(wifi_list, 250), TRUE, TRUE, 0);
	GtkWidget *row = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 10);
	wifi_pass = gtk_entry_new();
	gtk_entry_set_visibility(GTK_ENTRY(wifi_pass), FALSE);
	gtk_entry_set_placeholder_text(GTK_ENTRY(wifi_pass), "Password");
	gtk_widget_set_hexpand(wifi_pass, TRUE);
	g_signal_connect(wifi_pass, "activate", G_CALLBACK(wifi_connect), NULL);
	wifi_connect_btn = gtk_button_new_with_label("Connect");
	g_signal_connect(wifi_connect_btn, "clicked", G_CALLBACK(wifi_connect), NULL);
	GtkWidget *rescan = gtk_button_new_with_label("Scan again");
	g_signal_connect_swapped(rescan, "clicked", G_CALLBACK(wifi_scan), NULL);
	gtk_box_pack_start(GTK_BOX(row), wifi_pass, TRUE, TRUE, 0);
	gtk_box_pack_start(GTK_BOX(row), wifi_connect_btn, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(row), rescan, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(p), row, FALSE, FALSE, 0);
	return p;
}

/* ---------------------------------------------------------------- disk */

static char *boot_disk(void)
{
	/* the disk the installer itself runs from: never offered */
	g_autofree char *src = run_capture("findmnt -n -o SOURCE " REPO " 2>/dev/null; findmnt -n -o SOURCE /run/initramfs/live 2>/dev/null");
	g_strstrip(src);
	if (!*src)
		return NULL;
	g_auto(GStrv) lines = g_strsplit(src, "\n", 2);
	g_autofree char *cmd = g_strdup_printf("lsblk -no PKNAME '%s' 2>/dev/null | head -1", lines[0]);
	g_autofree char *pk = run_capture(cmd);
	g_strstrip(pk);
	return *pk ? g_strdup_printf("/dev/%s", pk) : g_strdup(lines[0]);
}

static void disk_selected(GtkListBox *b, GtkListBoxRow *row, gpointer d)
{
	if (!row)
		return;
	const char *dev = g_object_get_data(G_OBJECT(row), "key");
	g_free(C.disk);
	C.disk = g_strdup(dev);
	g_free(C.disk_label);
	C.disk_label = g_strdup(g_object_get_data(G_OBJECT(row), "label"));
	g_autofree char *cmd = g_strdup_printf("lsblk -nro NAME,SIZE,FSTYPE,LABEL '%s' | tail -n +2", dev);
	g_autofree char *parts = run_capture(cmd);
	g_strstrip(parts);
	g_autofree char *text = g_strdup_printf("%s\n\n%s", *parts ? "On this disk now (all of it will be erased):" : "This disk is empty.",
						*parts ? parts : "");
	gtk_label_set_text(GTK_LABEL(disk_info), text);
	g_autofree char *confirm = g_strdup_printf("Erase everything on %s and install Zurbax OS", C.disk_label);
	gtk_button_set_label(GTK_BUTTON(disk_confirm), confirm);
	gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(disk_confirm), FALSE);
}

static void fill_disks(void)
{
	clear_list(disk_list);
	g_autofree char *skip = boot_disk();
	g_autofree char *out = run_capture("lsblk -dnbro NAME,SIZE,TYPE,RM,TRAN,MODEL");
	g_auto(GStrv) lines = g_strsplit(out, "\n", -1);
	GtkWidget *first = NULL;
	for (int i = 0; lines[i]; i++) {
		g_auto(GStrv) f = g_strsplit(lines[i], " ", 6);
		if (g_strv_length(f) < 3 || !g_str_equal(f[2], "disk"))
			continue;
		if (g_str_has_prefix(f[0], "zram") || g_str_has_prefix(f[0], "loop") || g_str_has_prefix(f[0], "sr"))
			continue;
		g_autofree char *dev = g_strdup_printf("/dev/%s", f[0]);
		if (skip && g_str_equal(skip, dev))
			continue;
		guint64 bytes = g_ascii_strtoull(f[1], NULL, 10);
		if (bytes < 20ull * 1000 * 1000 * 1000)
			continue; /* too small for Zurbax */
		g_autofree char *size = g_format_size(bytes);
		g_autofree char *model = f[5] && *f[5] ? g_strcompress(f[5]) : g_strdup("Disk");
		g_strdelimit(model, "\\", ' ');
		const char *bus = f[4] && *f[4] ? f[4] : "";
		g_autofree char *title = g_strdup_printf("%s · %s", model, size);
		g_autofree char *sub = g_strdup_printf("%s%s%s%s", dev, *bus ? " · " : "", bus, g_str_equal(f[3], "1") ? " · removable" : "");
		GtkWidget *row = list_row(title, sub, dev);
		g_object_set_data_full(G_OBJECT(row), "label", g_strdup_printf("%s (%s, %s)", model, size, dev), g_free);
		gtk_container_add(GTK_CONTAINER(disk_list), row);
		if (!first)
			first = row;
	}
	gtk_widget_show_all(disk_list);
	if (first)
		gtk_list_box_select_row(GTK_LIST_BOX(disk_list), GTK_LIST_BOX_ROW(first));
	else
		gtk_label_set_text(GTK_LABEL(disk_info), "No disk of 20 GB or more was found.");
}

static GtkWidget *page_disk(void)
{
	GtkWidget *p = page_box("Disk", "Zurbax OS uses the whole disk you pick. Other disks are not touched.");
	disk_list = gtk_list_box_new();
	g_signal_connect(disk_list, "row-selected", G_CALLBACK(disk_selected), NULL);
	GtkWidget *sw = scrolled(disk_list, 70);
	gtk_widget_set_vexpand(sw, FALSE);
	gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(sw), TRUE);
	gtk_scrolled_window_set_max_content_height(GTK_SCROLLED_WINDOW(sw), 280);
	gtk_box_pack_start(GTK_BOX(p), sw, FALSE, FALSE, 0);
	disk_info = label("", "mono", 0);
	gtk_box_pack_start(GTK_BOX(p), disk_info, FALSE, FALSE, 0);
	disk_confirm = gtk_check_button_new_with_label("Erase everything on this disk and install Zurbax OS");
	gtk_style_context_add_class(gtk_widget_get_style_context(disk_confirm), "danger");
	gtk_box_pack_start(GTK_BOX(p), disk_confirm, FALSE, FALSE, 0);
	return p;
}

/* ------------------------------------------------------------- account */

static gboolean valid_user(const char *u)
{
	if (!*u || strlen(u) > 32 || !(g_ascii_islower(u[0]) || u[0] == '_'))
		return FALSE;
	for (const char *c = u; *c; c++)
		if (!(g_ascii_islower(*c) || g_ascii_isdigit(*c) || *c == '_' || *c == '-'))
			return FALSE;
	const char *reserved[] = { "root", "bin", "daemon", "adm", "lp", "sync", "shutdown", "halt", "mail", "nobody", "greetd", NULL };
	return !g_strv_contains(reserved, u);
}

static char *clean_hostname(const char *h)
{
	/* lowercase letters, digits and inner dashes, at most 63 */
	GString *o = g_string_new("");
	for (const char *c = h; *c && o->len < 63; c++) {
		char ch = g_ascii_tolower(*c);
		if (g_ascii_isalnum(ch))
			g_string_append_c(o, ch);
		else if ((ch == '-' || ch == ' ' || ch == '_') && o->len && o->str[o->len - 1] != '-')
			g_string_append_c(o, '-');
	}
	while (o->len && o->str[o->len - 1] == '-')
		g_string_truncate(o, o->len - 1);
	if (!o->len)
		g_string_assign(o, "zurbax");
	return g_string_free(o, FALSE);
}

static void name_changed(GtkEditable *e, gpointer d)
{
	/* suggest a user name from the first name */
	if (g_object_get_data(G_OBJECT(user_entry), "edited"))
		return;
	const char *n = gtk_entry_get_text(GTK_ENTRY(name_entry));
	GString *u = g_string_new("");
	for (const char *c = n; *c && *c != ' '; c++)
		if (g_ascii_isalnum(*c))
			g_string_append_c(u, g_ascii_tolower(*c));
	g_signal_handlers_block_matched(user_entry, G_SIGNAL_MATCH_DATA, 0, 0, NULL, NULL, GINT_TO_POINTER(1));
	gtk_entry_set_text(GTK_ENTRY(user_entry), u->str);
	g_signal_handlers_unblock_matched(user_entry, G_SIGNAL_MATCH_DATA, 0, 0, NULL, NULL, GINT_TO_POINTER(1));
	g_string_free(u, TRUE);
}

static void user_edited(GtkEditable *e, gpointer d)
{
	g_object_set_data(G_OBJECT(user_entry), "edited", GINT_TO_POINTER(1));
}

static GtkWidget *field(GtkWidget *grid, int row, const char *name, GtkWidget **entry, gboolean secret)
{
	gtk_grid_attach(GTK_GRID(grid), label(name, "field", 0), 0, row, 1, 1);
	*entry = gtk_entry_new();
	gtk_widget_set_hexpand(*entry, TRUE);
	if (secret)
		gtk_entry_set_visibility(GTK_ENTRY(*entry), FALSE);
	gtk_grid_attach(GTK_GRID(grid), *entry, 1, row, 1, 1);
	return *entry;
}

static GtkWidget *page_account(void)
{
	GtkWidget *p = page_box("Account", "You'll use this to log in and for admin tasks (sudo).");
	GtkWidget *g = gtk_grid_new();
	gtk_grid_set_row_spacing(GTK_GRID(g), 10);
	gtk_grid_set_column_spacing(GTK_GRID(g), 16);
	field(g, 0, "Your name", &name_entry, FALSE);
	field(g, 1, "User name", &user_entry, FALSE);
	field(g, 2, "Computer name", &host_entry, FALSE);
	field(g, 3, "Password", &pass_entry, TRUE);
	field(g, 4, "Password again", &pass2_entry, TRUE);
	gtk_entry_set_text(GTK_ENTRY(host_entry), "zurbax");
	g_signal_connect(name_entry, "changed", G_CALLBACK(name_changed), NULL);
	g_signal_connect_data(user_entry, "changed", G_CALLBACK(user_edited), GINT_TO_POINTER(1), NULL, 0);
	gtk_box_pack_start(GTK_BOX(p), g, FALSE, FALSE, 0);
	account_msg = label("", "error", 0);
	gtk_box_pack_start(GTK_BOX(p), account_msg, FALSE, FALSE, 0);
	return p;
}

/* -------------------------------------------------------- installing */

static double progress_target, progress_shown;
static gint64 phase_started;
static double phase_from, phase_to, phase_secs;

/* The Zurbax mark (ring + Z) in a 1640×1640 box. */
static const double ZPTS[][2] = {
	{ 371, 309 }, { 371, 591 }, { 809, 591 }, { 810, 596 }, { 359, 1119 }, { 359, 1332 }, { 1261, 1332 },
	{ 1261, 1050 }, { 831, 1049 }, { 831, 1044 }, { 910, 949 }, { 963, 787 }, { 820, 683 }, { 997, 682 },
	{ 1052, 514 }, { 1106, 680 }, { 1131, 682 }, { 1246, 543 }, { 1246, 309 },
};

static void ring_path(cairo_t *cr)
{
	cairo_set_fill_rule(cr, CAIRO_FILL_RULE_EVEN_ODD);
	cairo_arc(cr, 820, 820, 809, 0, 2 * G_PI);
	cairo_new_sub_path(cr);
	cairo_arc_negative(cr, 820, 820, 709, 2 * G_PI, 0);
	cairo_close_path(cr);
}

static void z_path(cairo_t *cr)
{
	cairo_move_to(cr, ZPTS[0][0], ZPTS[0][1]);
	for (guint i = 1; i < G_N_ELEMENTS(ZPTS); i++)
		cairo_line_to(cr, ZPTS[i][0], ZPTS[i][1]);
	cairo_close_path(cr);
}

/* the part of the 1640-unit box below the liquid line, with a gentle wave */
static void liquid_path(cairo_t *cr)
{
	double level = 1640 * (1 - progress_shown), t = g_get_monotonic_time() / 1e6;
	cairo_move_to(cr, 0, 1640);
	for (int x = 0; x <= 1640; x += 20) {
		double wave = progress_shown > 0.001 && progress_shown < 0.999 ? 14 * sin(x / 120.0 + t * 3.0) : 0;
		cairo_line_to(cr, x, level + wave);
	}
	cairo_line_to(cr, 1640, 1640);
	cairo_close_path(cr);
}

static void fill_part(cairo_t *cr, void (*shape)(cairo_t *), double r, double g, double b)
{
	/* empty: a faint outline; full: the logo's own colour */
	cairo_new_path(cr);
	shape(cr);
	cairo_set_source_rgba(cr, 1, 1, 1, 0.07);
	cairo_fill_preserve(cr);
	cairo_set_source_rgba(cr, 1, 1, 1, 0.2);
	cairo_set_line_width(cr, 6);
	cairo_stroke(cr);
	cairo_save(cr);
	cairo_new_path(cr);
	shape(cr);
	cairo_clip(cr);
	cairo_new_path(cr);
	liquid_path(cr);
	cairo_set_source_rgb(cr, r, g, b);
	cairo_fill(cr);
	cairo_restore(cr);
}

static gboolean draw_logo(GtkWidget *w, cairo_t *cr, gpointer d)
{
	int W = gtk_widget_get_allocated_width(w), H = gtk_widget_get_allocated_height(w);
	double size = MIN(W, H) * 0.92, scale = size / 1640.0;
	cairo_translate(cr, (W - size) / 2, (H - size) / 2);
	cairo_scale(cr, scale, scale);
	fill_part(cr, ring_path, 0.949, 0.949, 0.949); /* the white ring */
	fill_part(cr, z_path, 0.898, 0.188, 0.165);    /* the red Z */
	return FALSE;
}

static gboolean animate(GtkWidget *w, GdkFrameClock *clock, gpointer d)
{
	/* within a long phase, creep toward its end so the logo never stalls */
	if (phase_secs > 0) {
		double el = (g_get_monotonic_time() - phase_started) / 1e6;
		double crept = phase_from + (phase_to - phase_from) * (1 - exp(-el / phase_secs));
		if (crept > progress_target)
			progress_target = crept;
	}
	progress_shown += (progress_target - progress_shown) * 0.06;
	g_autofree char *pct = g_strdup_printf("%d%%", (int)floor(progress_shown * 100 + 0.2));
	gtk_label_set_text(GTK_LABEL(percent_label), pct);
	gtk_widget_queue_draw(logo_area);
	return G_SOURCE_CONTINUE;
}

static void phase(double from, double to, double secs, const char *status)
{
	if (from > progress_target)
		progress_target = from;
	phase_from = MAX(from, progress_target);
	phase_to = MAX(to, phase_from);
	phase_secs = secs;
	phase_started = g_get_monotonic_time();
	if (status)
		gtk_label_set_text(GTK_LABEL(status_label), status);
}

static GtkWidget *page_installing(void)
{
	GtkWidget *p = gtk_box_new(GTK_ORIENTATION_VERTICAL, 10);
	gtk_style_context_add_class(gtk_widget_get_style_context(p), "installing");
	logo_area = gtk_drawing_area_new();
	gtk_widget_set_size_request(logo_area, 320, 320);
	gtk_widget_set_vexpand(logo_area, TRUE);
	g_signal_connect(logo_area, "draw", G_CALLBACK(draw_logo), NULL);
	gtk_box_pack_start(GTK_BOX(p), logo_area, TRUE, TRUE, 0);
	percent_label = label("0%", "percent", 0.5);
	gtk_box_pack_start(GTK_BOX(p), percent_label, FALSE, FALSE, 0);
	status_label = label("Getting ready…", "status", 0.5);
	gtk_box_pack_start(GTK_BOX(p), status_label, FALSE, FALSE, 0);
	gtk_widget_add_tick_callback(logo_area, animate, NULL, NULL);
	return p;
}

/* --------------------------------------------------------------- done */

static GtkWidget *classic_btn;

static void restart_clicked(GtkButton *b, gpointer d)
{
	g_spawn_command_line_async("systemctl reboot", NULL);
}

static void classic_clicked(GtkButton *b, gpointer d)
{
	/* the session script starts Fedora's standard installer on exit code 3 */
	log_line("switching to the classic installer");
	exit(3);
}

static GtkWidget *page_done(void)
{
	GtkWidget *p = gtk_box_new(GTK_ORIENTATION_VERTICAL, 14);
	gtk_style_context_add_class(gtk_widget_get_style_context(p), "page");
	done_title = label("Zurbax OS is installed", "title", 0.5);
	done_text = label("Remove the USB stick, then restart.\n\nOn the first restart a blue screen asks about a key: choose “Enroll MOK”, then “Continue”, and type the password universalblue. It lets the NVIDIA driver run with Secure Boot.", "subtitle", 0.5);
	gtk_label_set_justify(GTK_LABEL(done_text), GTK_JUSTIFY_CENTER);
	done_btn = gtk_button_new_with_label("Restart");
	gtk_style_context_add_class(gtk_widget_get_style_context(done_btn), "suggested-action");
	g_signal_connect(done_btn, "clicked", G_CALLBACK(restart_clicked), NULL);
	log_view = gtk_text_view_new();
	gtk_text_view_set_editable(GTK_TEXT_VIEW(log_view), FALSE);
	gtk_text_view_set_monospace(GTK_TEXT_VIEW(log_view), TRUE);
	GtkWidget *logscroll = scrolled(log_view, 200);
	gtk_widget_set_no_show_all(logscroll, TRUE);
	g_object_set_data(G_OBJECT(p), "log", logscroll);
	gtk_widget_set_valign(p, GTK_ALIGN_CENTER);
	gtk_box_pack_start(GTK_BOX(p), done_title, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(p), done_text, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(p), logscroll, TRUE, TRUE, 0);
	GtkWidget *btns = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 10);
	gtk_widget_set_halign(btns, GTK_ALIGN_CENTER);
	classic_btn = gtk_button_new_with_label("Use the classic installer");
	g_signal_connect(classic_btn, "clicked", G_CALLBACK(classic_clicked), NULL);
	gtk_widget_set_no_show_all(classic_btn, TRUE);
	gtk_box_pack_start(GTK_BOX(btns), classic_btn, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(btns), done_btn, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(p), btns, FALSE, FALSE, 0);
	return p;
}

/* -------------------------------------------------------- the install */

static char *hash_password(const char *pw)
{
	static const char abc[] = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789./";
	unsigned char rnd[16];
	if (getrandom(rnd, sizeof rnd, 0) != sizeof rnd)
		for (guint i = 0; i < sizeof rnd; i++)
			rnd[i] = (unsigned char)g_random_int();
	char salt[3 + 16 + 2] = "$6$";
	for (int i = 0; i < 16; i++)
		salt[3 + i] = abc[rnd[i] % 64];
	salt[19] = '$';
	salt[20] = '\0';
	struct crypt_data data = { 0 };
	const char *h = crypt_r(pw, salt, &data);
	return h && h[0] == '$' ? g_strdup(h) : NULL;
}

static char *ks_quote(const char *s)
{
	/* kickstart options are split like a shell line */
	return g_shell_quote(s);
}

static gboolean write_kickstart(GError **err)
{
	g_autofree char *hash = hash_password(C.password);
	if (!hash) {
		g_set_error_literal(err, G_IO_ERROR, G_IO_ERROR_FAILED, "couldn't encrypt the password");
		return FALSE;
	}
	const char *disk = C.disk + (g_str_has_prefix(C.disk, "/dev/") ? 5 : 0);
	g_autofree char *q_name = ks_quote(C.fullname && *C.fullname ? C.fullname : C.user);
	g_autofree char *q_host = ks_quote(C.hostname && *C.hostname ? C.hostname : "zurbax");
	g_autoptr(GString) ks = g_string_new("# Zurbax OS installation (written by zurbax-installer)\n");
	/* the ISO's own payload part first (where to install Zurbax OS from, and
	 * its last step); the choices below come after it, so they win */
	if (g_file_test(REPO "/osbuild-base.ks", G_FILE_TEST_EXISTS))
		g_string_append(ks, "%include " REPO "/osbuild-base.ks\n");
	else
		g_string_append(ks, "ostreecontainer --url=" REPO "/container --transport=oci\n");
	g_string_append_printf(ks, "lang %s.UTF-8\n", C.lang->locale);
	g_string_append_printf(ks, "keyboard --xlayouts=%s\n", C.keymap);
	g_string_append_printf(ks, "timezone %s --utc\n", C.zone ? C.zone : "UTC");
	g_string_append_printf(ks, "network --hostname=%s\n", q_host);
	g_string_append_printf(ks, "ignoredisk --only-use=%s\n", disk);
	g_string_append_printf(ks, "zerombr\nclearpart --all --initlabel --drives=%s --disklabel=gpt\nautopart --nohome\n", disk);
	/* a start with the splash and no text (plus the test's own arguments) */
	g_autofree char *kargs = g_strjoin(" ", "rhgb quiet loglevel=3 rd.udev.log_level=3 systemd.show_status=false vt.global_cursor_default=0",
					   C.kernel_args && *C.kernel_args ? C.kernel_args : NULL, NULL);
	g_autofree char *q_args = ks_quote(kargs);
	g_string_append_printf(ks, "bootloader --boot-drive=%s --append=%s\n", disk, q_args);
	g_string_append(ks, "rootpw --lock\n");
	g_string_append_printf(ks, "user --name=%s --gecos=%s --groups=wheel --iscrypted --password=%s\n", C.user, q_name, hash);
	g_string_append(ks, "xconfig --startxonboot\n");
	/* "reboot" makes the engine finish on its own; the stand-in systemctl
	 * keeps it from restarting, so the last page can show */
	g_string_append(ks, "reboot\n");
	/* the NVIDIA driver's Secure Boot key, confirmed once at the first restart */
	if (!C.skip_mok)
	g_string_append(ks,
		"%post --log=/root/zurbax-post.log\n"
		"key=$(ls /etc/pki/akmods/certs/*.der 2>/dev/null | head -1)\n"
		"if [ -n \"$key\" ] && command -v mokutil >/dev/null && [ -d /sys/firmware/efi ]; then\n"
		"  mokutil --timeout -1 || :\n"
		"  printf 'universalblue\\nuniversalblue\\n' | mokutil --import \"$key\" || :\n"
		"fi\n"
		"%end\n");
	/* the boot menu's look, where the boot menu can read it (the system
	 * also keeps it there itself, from its next start on) */
	g_string_append(ks,
		"%post --log=/root/zurbax-post-boot.log\n"
		"if [ -d /usr/share/zurbax/boot/grub-theme ] && [ -d /boot/grub2 ]; then\n"
		"  mkdir -p /boot/grub2/themes && rm -rf /boot/grub2/themes/zurbax\n"
		"  cp -r /usr/share/zurbax/boot/grub-theme /boot/grub2/themes/zurbax || :\n"
		"fi\n"
		"%end\n");
	/* the Wi-Fi joined here works on the installed system too */
	g_string_append(ks,
		"%post --nochroot\n"
		"if [ -d /etc/NetworkManager/system-connections ]; then\n"
		"  mkdir -p /mnt/sysimage/etc/NetworkManager/system-connections\n"
		"  cp -n /etc/NetworkManager/system-connections/* /mnt/sysimage/etc/NetworkManager/system-connections/ 2>/dev/null || :\n"
		"  chmod 600 /mnt/sysimage/etc/NetworkManager/system-connections/* 2>/dev/null || :\n"
		"fi\n"
		"%end\n");
	return g_file_set_contents(KS_PATH, ks->str, -1, err);
}

static GString *recent; /* last output lines, for the error page */
static GSubprocess *engine_proc;
static guint error_timer;

static gboolean engine_stopped_for_error;

static gboolean error_timer_fired(void)
{
	return engine_stopped_for_error;
}

static gboolean stop_stuck_engine(gpointer d)
{
	error_timer = 0;
	if (engine_proc) {
		log_line("the install engine reported an error and kept running: stopping it");
		engine_stopped_for_error = TRUE;
		g_subprocess_force_exit(engine_proc);
	}
	return G_SOURCE_REMOVE;
}

static void handle_line(const char *line)
{
	if (!*line)
		return;
	log_line(line);
	g_string_append_printf(recent, "%s\n", line);
	if (recent->len > 12000)
		g_string_erase(recent, 0, recent->len - 8000);
	g_autofree char *l = g_ascii_strdown(line, -1);
	if (!error_timer && (strstr(l, "traceback") || strstr(l, "an unknown error has occurred") || strstr(l, "installation failed") ||
			     strstr(l, "kickstart insufficient") || strstr(l, "the installation was stopped")))
		error_timer = g_timeout_add_seconds(60, stop_stuck_engine, NULL);

	/* the install engine's own step names, in the order it runs them (only
	 * the start of a line counts, so its summary screen can't match) */
	static const struct { const char *start; double at, to, secs; const char *status; } STEPS[] = {
		{ "setting up the installation environment", 0.02, 0.04, 20, "Getting ready…" },
		{ "configuring storage", 0.04, 0.10, 20, "Preparing the disk…" },
		{ "creating ", 0.05, 0.10, 20, "Preparing the disk…" },
		{ "running pre-installation", 0.11, 0.13, 10, "Getting ready to copy…" },
		{ "installing the software", 0.14, 0.15, 10, "Copying Zurbax OS to the disk…" },
		{ "deployment starting", 0.15, 0.85, 330, "Copying Zurbax OS to the disk…" },
		{ "bootc deployment in progress", 0.15, 0.85, 330, "Copying Zurbax OS to the disk…" },
		{ "deploying image", 0.15, 0.85, 330, "Copying Zurbax OS to the disk…" },
		{ "deployment complete", 0.86, 0.87, 10, "Copying Zurbax OS to the disk…" },
		{ "bootc deployment complete", 0.86, 0.87, 10, "Copying Zurbax OS to the disk…" },
		{ "installing boot loader", 0.88, 0.89, 10, "Installing the boot loader…" },
		{ "performing post-installation setup", 0.89, 0.91, 15, "Setting up your account and settings…" },
		{ "configuring installed system", 0.91, 0.92, 10, "Setting up your account and settings…" },
		{ "writing network configuration", 0.92, 0.93, 10, "Setting up your account and settings…" },
		{ "creating users", 0.93, 0.94, 10, "Setting up your account and settings…" },
		{ "generating initramfs", 0.94, 0.96, 30, "Finishing up…" },
		{ "storing configuration files", 0.96, 0.97, 10, "Finishing up…" },
		{ "running post-installation scripts", 0.97, 0.98, 20, "Finishing up…" },
		{ "finalizing installation", 0.98, 0.99, 10, "Finishing up…" },
		{ "complete!", 0.99, 0.995, 5, "Finishing up…" },
	};
	for (guint i = 0; i < G_N_ELEMENTS(STEPS); i++)
		if (g_str_has_prefix(l, STEPS[i].start) && STEPS[i].at >= progress_target - 0.001) {
			phase(STEPS[i].at, STEPS[i].to, STEPS[i].secs, STEPS[i].status);
			break;
		}
	/* copying with a percentage ("Receiving objects: 45% …"): follow it */
	int pct;
	const char *s = strstr(l, "receiving objects:");
	if (s && sscanf(s, "receiving objects: %d%%", &pct) == 1 && pct >= 0 && pct <= 100) {
		double v = 0.15 + 0.70 * pct / 100.0;
		if (v > progress_target)
			progress_target = v;
	}
}

static void show_done(gboolean ok)
{
	phase_secs = 0;
	if (ok) {
		progress_target = 1.0;
		gtk_label_set_text(GTK_LABEL(status_label), "Done");
	}
	gtk_stack_set_visible_child_name(GTK_STACK(stack), "done");
	gtk_widget_hide(back_btn);
	gtk_widget_hide(next_btn);
	if (!ok) {
		gtk_label_set_text(GTK_LABEL(done_title), "The installation didn't finish");
		gtk_label_set_text(GTK_LABEL(done_text), "Nothing else on your computer was changed apart from the disk you picked. The messages below say what went wrong; a photo of them helps. The log is in " LOG_PATH ".");
		GtkWidget *logscroll = g_object_get_data(G_OBJECT(gtk_widget_get_parent(gtk_widget_get_parent(done_btn))), "log");
		gtk_text_buffer_set_text(gtk_text_view_get_buffer(GTK_TEXT_VIEW(log_view)), recent->str, -1);
		gtk_widget_set_no_show_all(logscroll, FALSE);
		gtk_widget_show_all(logscroll);
		gtk_button_set_label(GTK_BUTTON(done_btn), "Restart");
		gtk_widget_show(classic_btn);
	}
	log_line(ok ? "done" : "failed");
	if (C.auto_mode && C.poweroff)
		g_spawn_command_line_async(ok ? "systemctl poweroff" : "sh -c 'sleep 20; systemctl poweroff'", NULL);
}

static void read_line(GObject *src, GAsyncResult *res, gpointer d);

static void install_exited(GObject *src, GAsyncResult *res, gpointer d)
{
	GSubprocess *p = G_SUBPROCESS(src);
	g_subprocess_wait_finish(p, res, NULL);
	engine_proc = NULL;
	if (error_timer) {
		g_source_remove(error_timer);
		error_timer = 0;
	}
	gboolean ok = g_subprocess_get_successful(p) && !error_timer_fired() && !strstr(recent->str, "Traceback") &&
		      !g_strrstr(recent->str, "An unknown error has occurred");
	g_autofree char *msg = g_strdup_printf("install engine exited with %d", g_subprocess_get_exit_status(p));
	log_line(msg);
	show_done(ok);
	g_object_unref(p);
}

static void read_line(GObject *src, GAsyncResult *res, gpointer d)
{
	GDataInputStream *in = G_DATA_INPUT_STREAM(src);
	gsize len;
	g_autofree char *line = g_data_input_stream_read_line_finish_utf8(in, res, &len, NULL);
	if (!line) {
		g_object_unref(in);
		return;
	}
	handle_line(g_strstrip(line));
	g_data_input_stream_read_line_async(in, G_PRIORITY_DEFAULT, NULL, read_line, NULL);
}

static void start_install(void)
{
	recent = g_string_new("");
	gtk_stack_set_visible_child_name(GTK_STACK(stack), "installing");
	gtk_widget_hide(back_btn);
	gtk_widget_hide(next_btn);
	gtk_widget_hide(steps_box);
	g_autoptr(GError) err = NULL;
	g_autofree char *summary = g_strdup_printf("installing to %s, %s, %s, %s, user %s", C.disk, C.lang->locale, C.keymap,
						   C.zone ? C.zone : "UTC", C.user);
	log_line(summary);
	if (!write_kickstart(&err)) {
		g_string_append_printf(recent, "%s\n", err->message);
		show_done(FALSE);
		return;
	}
	phase(0.0, 0.04, 30, "Starting…");
	/* ZURBAX_INSTALLER_ENGINE stands in for Anaconda when testing the screens */
	const char *engine = g_getenv("ZURBAX_INSTALLER_ENGINE");
	const char *argv_real[] = { "anaconda", "--cmdline", "--kickstart", KS_PATH, NULL };
	const char *argv_test[] = { "/bin/sh", "-c", engine, NULL };
	const char **argv = engine && *engine ? argv_test : argv_real;
	GSubprocessLauncher *l = g_subprocess_launcher_new(G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_MERGE);
	g_subprocess_launcher_setenv(l, "TERM", "dumb", TRUE);
	g_subprocess_launcher_setenv(l, "ZURBAX_ENGINE", "1", TRUE);
	/* Anaconda restarts or halts the computer when it ends ("systemctl
	 * --no-wall reboot"): a stand-in systemctl first on its PATH lets this
	 * program show its last page instead and restart when asked */
	if (g_mkdir_with_parents("/tmp/zurbax-shim", 0755) == 0 &&
	    g_file_set_contents("/tmp/zurbax-shim/systemctl",
				"#!/bin/sh\n"
				"case \"$1 $2\" in\n"
				"\"--no-wall reboot\"|\"--no-wall halt\"|\"--no-wall poweroff\"|\"--no-wall kexec\")\n"
				"  echo \"install engine finished (asked to $2; the Zurbax installer decides)\"; exit 0 ;;\n"
				"esac\n"
				"exec /usr/bin/systemctl \"$@\"\n", -1, NULL)) {
		chmod("/tmp/zurbax-shim/systemctl", 0755);
		g_autofree char *path = g_strdup_printf("/tmp/zurbax-shim:%s", g_getenv("PATH") ? g_getenv("PATH") : "/usr/bin:/usr/sbin:/bin:/sbin");
		g_subprocess_launcher_setenv(l, "PATH", path, TRUE);
	}
	g_subprocess_launcher_setenv(l, "LANG", "en_US.UTF-8", TRUE);
	GSubprocess *p = g_subprocess_launcher_spawnv(l, argv, &err);
	g_object_unref(l);
	if (!p) {
		g_string_append_printf(recent, "couldn't start the install engine: %s\n", err->message);
		show_done(FALSE);
		return;
	}
	GDataInputStream *in = g_data_input_stream_new(g_subprocess_get_stdout_pipe(p));
	g_data_input_stream_set_newline_type(in, G_DATA_STREAM_NEWLINE_TYPE_ANY);
	g_data_input_stream_read_line_async(in, G_PRIORITY_DEFAULT, NULL, read_line, NULL);
	engine_proc = p;
	g_subprocess_wait_async(p, NULL, install_exited, NULL);
}

/* ---------------------------------------------------------- navigation */

static int current_page(void)
{
	const char *n = gtk_stack_get_visible_child_name(GTK_STACK(stack));
	for (guint i = 0; i < G_N_ELEMENTS(PAGES); i++)
		if (g_str_equal(PAGES[i], n))
			return (int)i;
	return 0;
}

static void update_nav(void)
{
	int i = current_page();
	gtk_widget_set_visible(back_btn, i > 0 && i < 5);
	gtk_button_set_label(GTK_BUTTON(next_btn), i == 4 ? "Install" : "Next");
	GList *kids = gtk_container_get_children(GTK_CONTAINER(steps_box));
	int k = 0;
	for (GList *l = kids; l; l = l->next, k++) {
		GtkStyleContext *sc = gtk_widget_get_style_context(l->data);
		gtk_style_context_remove_class(sc, "current");
		gtk_style_context_remove_class(sc, "past");
		gtk_style_context_add_class(sc, k == i ? "current" : k < i ? "past" : "future");
	}
	g_list_free(kids);
	if (i == 2)
		wifi_scan();
	if (i == 3)
		fill_disks();
	if (i == 1 && !C.zone) {
		C.zone = g_strdup(C.lang ? C.lang->zone : "UTC");
		fill_zones();
	}
}

static gboolean check_page(int i)
{
	if (i == 0) {
		if (!C.lang)
			return FALSE;
		g_free(C.keymap);
		C.keymap = gtk_combo_box_text_get_active_text(GTK_COMBO_BOX_TEXT(keymap_combo));
		if (!C.keymap)
			C.keymap = g_strdup(C.lang->keymap);
		return TRUE;
	}
	if (i == 1)
		return C.zone != NULL;
	if (i == 3)
		return C.disk && gtk_toggle_button_get_active(GTK_TOGGLE_BUTTON(disk_confirm));
	if (i == 4) {
		const char *u = gtk_entry_get_text(GTK_ENTRY(user_entry));
		const char *p1 = gtk_entry_get_text(GTK_ENTRY(pass_entry)), *p2 = gtk_entry_get_text(GTK_ENTRY(pass2_entry));
		const char *msg = NULL;
		if (!valid_user(u))
			msg = "User name: lowercase letters, digits, - and _, starting with a letter.";
		else if (!*p1)
			msg = "Choose a password.";
		else if (!g_str_equal(p1, p2))
			msg = "The two passwords don't match.";
		gtk_label_set_text(GTK_LABEL(account_msg), msg ? msg : "");
		if (msg)
			return FALSE;
		g_free(C.user); g_free(C.password); g_free(C.fullname); g_free(C.hostname);
		C.user = g_strdup(u);
		C.password = g_strdup(p1);
		C.fullname = g_strdup(gtk_entry_get_text(GTK_ENTRY(name_entry)));
		C.hostname = clean_hostname(gtk_entry_get_text(GTK_ENTRY(host_entry)));
		return TRUE;
	}
	return TRUE;
}

static void go_next(GtkButton *b, gpointer d)
{
	int i = current_page();
	if (!check_page(i))
		return;
	if (i == 4) {
		start_install();
		return;
	}
	gtk_stack_set_visible_child_name(GTK_STACK(stack), PAGES[i + 1]);
	update_nav();
}

static void go_back(GtkButton *b, gpointer d)
{
	int i = current_page();
	if (i > 0) {
		gtk_stack_set_visible_child_name(GTK_STACK(stack), PAGES[i - 1]);
		update_nav();
	}
}

/* --------------------------------------------------------------- style */

static const char *CSS =
	"window { background: #0a0a0a; color: #ececec; }"
	".brand { font-weight: 900; letter-spacing: 6px; color: #e5302a; font-size: 14px; }"
	".steps label { color: #555; font-size: 12px; margin: 0 10px; }"
	".steps label.past { color: #9a9a9a; }"
	".steps label.current { color: #ececec; font-weight: 700; }"
	".page { padding: 8px 0; }"
	".title { font-size: 34px; font-weight: 800; color: #ffffff; }"
	".subtitle { color: #9a9a9a; font-size: 14px; }"
	".preview, .mono { font-family: monospace; color: #cfcfcf; }"
	".field { color: #9a9a9a; }"
	".error { color: #ff5a52; }"
	".danger { color: #ff8a84; font-weight: 700; margin-top: 10px; }"
	"checkbutton check { min-width: 18px; min-height: 18px; border-radius: 5px; border: 2px solid #ff5a52; background: #151515; margin-right: 8px; }"
	"checkbutton check:checked { background-color: #e5302a; border-color: #e5302a; color: #fff; }"
	".list-frame { border: 1px solid #262626; border-radius: 10px; background: #111; }"
	"list { background: transparent; }"
	"list row { padding: 10px 14px; border-radius: 8px; margin: 2px 4px; }"
	"list row:selected { background: #e5302a; color: #fff; }"
	"list row:selected .row-sub { color: #ffe1df; }"
	".row-title { font-size: 15px; }"
	".row-sub { color: #8a8a8a; font-size: 12px; }"
	"entry { background: #151515; color: #ececec; border: 1px solid #2a2a2a; border-radius: 8px; padding: 8px 10px; min-height: 22px; }"
	"entry:focus { border-color: #e5302a; }"
	"button { background: #1b1b1b; color: #ececec; border: 1px solid #2a2a2a; border-radius: 8px; padding: 8px 18px; box-shadow: none; text-shadow: none; }"
	"button:hover { background: #242424; }"
	"button.suggested-action { background: #e5302a; border-color: #e5302a; color: #fff; font-weight: 700; padding: 10px 30px; }"
	"button.suggested-action:hover { background: #ff3b33; }"
	"combobox button { padding: 6px 12px; }"
	".installing { padding: 30px; }"
	".percent { font-size: 44px; font-weight: 800; color: #ffffff; font-family: monospace; }"
	".status { color: #9a9a9a; font-size: 15px; }"
	"textview, textview text { background: #111; color: #cfcfcf; }";

/* -------------------------------------------------------------- answers */

static gboolean load_answers(void)
{
	g_autofree char *cmdline = NULL;
	g_autofree char *path = NULL;
	if (g_file_get_contents("/proc/cmdline", &cmdline, NULL, NULL)) {
		g_auto(GStrv) args = g_strsplit_set(cmdline, " \n", -1);
		for (int i = 0; args[i]; i++)
			if (g_str_has_prefix(args[i], "zurbax.answers="))
				path = g_strdup(args[i] + 15);
	}
	if (!path && g_getenv("ZURBAX_INSTALLER_ANSWERS"))
		path = g_strdup(g_getenv("ZURBAX_INSTALLER_ANSWERS"));
	if (!path && g_file_test(REPO "/zurbax-test-answers.ini", G_FILE_TEST_EXISTS))
		path = g_strdup(REPO "/zurbax-test-answers.ini");
	if (!path)
		return FALSE;
	g_autoptr(GKeyFile) kf = g_key_file_new();
	if (!g_key_file_load_from_file(kf, path, G_KEY_FILE_NONE, NULL))
		return FALSE;
	g_autofree char *loc = g_key_file_get_string(kf, "install", "language", NULL);
	C.lang = &LANGS[0];
	for (guint i = 0; loc && i < G_N_ELEMENTS(LANGS); i++)
		if (g_str_equal(LANGS[i].locale, loc))
			C.lang = &LANGS[i];
	C.keymap = g_key_file_get_string(kf, "install", "keyboard", NULL);
	if (!C.keymap)
		C.keymap = g_strdup(C.lang->keymap);
	C.zone = g_key_file_get_string(kf, "install", "timezone", NULL);
	C.disk = g_key_file_get_string(kf, "install", "disk", NULL);
	C.user = g_key_file_get_string(kf, "install", "user", NULL);
	C.password = g_key_file_get_string(kf, "install", "password", NULL);
	C.fullname = g_key_file_get_string(kf, "install", "fullname", NULL);
	C.hostname = g_key_file_get_string(kf, "install", "hostname", NULL);
	C.poweroff = g_key_file_get_boolean(kf, "install", "poweroff", NULL);
	C.kernel_args = g_key_file_get_string(kf, "install", "kernel_args", NULL);
	/* a test VM would wait at the firmware's key screen on its first boot */
	C.skip_mok = g_key_file_has_key(kf, "install", "secure_boot_key", NULL) &&
		     !g_key_file_get_boolean(kf, "install", "secure_boot_key", NULL);
	if (!C.disk || !C.user || !C.password)
		return FALSE;
	C.auto_mode = TRUE;
	log_line("answers file found: installing without questions");
	return TRUE;
}

/* ----------------------------------------------------------------- main */

static void activate(GtkApplication *app, gpointer d)
{
	GtkCssProvider *css = gtk_css_provider_new();
	gtk_css_provider_load_from_data(css, CSS, -1, NULL);
	gtk_style_context_add_provider_for_screen(gdk_screen_get_default(), GTK_STYLE_PROVIDER(css), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);
	g_object_set(gtk_settings_get_default(), "gtk-application-prefer-dark-theme", TRUE, NULL);

	win = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(win), "Install Zurbax OS");
	gtk_window_set_default_size(GTK_WINDOW(win), 1024, 720);
	gtk_window_fullscreen(GTK_WINDOW(win));

	GtkWidget *outer = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_set_margin_start(outer, 64);
	gtk_widget_set_margin_end(outer, 64);
	gtk_widget_set_margin_top(outer, 36);
	gtk_widget_set_margin_bottom(outer, 36);

	GtkWidget *top = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_box_pack_start(GTK_BOX(top), label("ZURBAX", "brand", 0), FALSE, FALSE, 0);
	steps_box = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_style_context_add_class(gtk_widget_get_style_context(steps_box), "steps");
	for (guint i = 0; i < G_N_ELEMENTS(STEP_NAMES); i++)
		gtk_box_pack_start(GTK_BOX(steps_box), gtk_label_new(STEP_NAMES[i]), FALSE, FALSE, 0);
	gtk_box_pack_end(GTK_BOX(top), steps_box, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(outer), top, FALSE, FALSE, 0);

	stack = gtk_stack_new();
	gtk_stack_set_transition_type(GTK_STACK(stack), GTK_STACK_TRANSITION_TYPE_CROSSFADE);
	gtk_widget_set_margin_top(stack, 28);
	GtkWidget *center = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_set_size_request(stack, 720, -1);
	gtk_box_set_center_widget(GTK_BOX(center), stack);
	gtk_widget_set_vexpand(center, TRUE);
	gtk_stack_add_named(GTK_STACK(stack), page_language(), "language");
	gtk_stack_add_named(GTK_STACK(stack), page_time(), "time");
	gtk_stack_add_named(GTK_STACK(stack), page_wifi(), "wifi");
	gtk_stack_add_named(GTK_STACK(stack), page_disk(), "disk");
	gtk_stack_add_named(GTK_STACK(stack), page_account(), "account");
	gtk_stack_add_named(GTK_STACK(stack), page_installing(), "installing");
	gtk_stack_add_named(GTK_STACK(stack), page_done(), "done");
	gtk_box_pack_start(GTK_BOX(outer), center, TRUE, TRUE, 0);

	GtkWidget *nav = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 10);
	back_btn = gtk_button_new_with_label("Back");
	next_btn = gtk_button_new_with_label("Next");
	gtk_style_context_add_class(gtk_widget_get_style_context(next_btn), "suggested-action");
	g_signal_connect(back_btn, "clicked", G_CALLBACK(go_back), NULL);
	g_signal_connect(next_btn, "clicked", G_CALLBACK(go_next), NULL);
	gtk_box_pack_start(GTK_BOX(nav), back_btn, FALSE, FALSE, 0);
	gtk_box_pack_end(GTK_BOX(nav), next_btn, FALSE, FALSE, 0);
	gtk_box_pack_start(GTK_BOX(outer), nav, FALSE, FALSE, 0);

	gtk_container_add(GTK_CONTAINER(win), outer);
	gtk_widget_show_all(win);
	log_line("ready");
	if (load_answers()) {
		start_install();
	} else {
		/* ZURBAX_INSTALLER_PAGE opens another page first (for screenshots) */
		const char *first = g_getenv("ZURBAX_INSTALLER_PAGE");
		gboolean known = FALSE;
		for (guint i = 0; first && i < 5; i++)
			known |= g_str_equal(first, PAGES[i]);
		gtk_stack_set_visible_child_name(GTK_STACK(stack), known ? first : "language");
		update_nav();
	}
}

int main(int argc, char **argv)
{
	GtkApplication *app = gtk_application_new("org.zurbax.Installer", G_APPLICATION_NON_UNIQUE);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	int rc = g_application_run(G_APPLICATION(app), argc, argv);
	g_object_unref(app);
	return rc;
}
