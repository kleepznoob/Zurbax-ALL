/* zurbax-launchpad: every app on one full screen, like macOS Launchpad.
 *
 * Big icons in a grid with a search box on top: type to filter, Enter or a
 * click opens the app, Esc or a click on empty space closes. Opened from
 * the dock's Launchpad button; running it again closes it. */
#include "zx.h"
#include <gio/gdesktopappinfo.h>
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

static GtkWidget *win, *search, *flow;
static GPtrArray *apps; /* GAppInfo*, sorted by name */

static void close_pad(void)
{
	gtk_window_close(GTK_WINDOW(win));
}

static void launch(GAppInfo *a)
{
	g_autoptr(GAppLaunchContext) ctx = G_APP_LAUNCH_CONTEXT(gdk_display_get_app_launch_context(gdk_display_get_default()));
	g_autoptr(GError) err = NULL;
	if (!g_app_info_launch(a, NULL, ctx, &err))
		g_printerr("zurbax-launchpad: %s\n", err->message);
	close_pad();
}

static gboolean matches(GAppInfo *a, const char *q)
{
	if (!*q)
		return TRUE;
	g_autofree char *name = g_utf8_casefold(g_app_info_get_name(a), -1);
	if (strstr(name, q))
		return TRUE;
	const char *desc = g_app_info_get_description(a);
	g_autofree char *d = desc ? g_utf8_casefold(desc, -1) : NULL;
	if (d && strstr(d, q))
		return TRUE;
	const char *const *kw = G_IS_DESKTOP_APP_INFO(a) ? g_desktop_app_info_get_keywords(G_DESKTOP_APP_INFO(a)) : NULL;
	for (int i = 0; kw && kw[i]; i++) {
		g_autofree char *k = g_utf8_casefold(kw[i], -1);
		if (g_str_has_prefix(k, q))
			return TRUE;
	}
	return FALSE;
}

static gboolean filter(GtkFlowBoxChild *child, gpointer d)
{
	GAppInfo *a = g_object_get_data(G_OBJECT(child), "app");
	g_autofree char *q = g_utf8_casefold(gtk_editable_get_text(GTK_EDITABLE(search)), -1);
	return matches(a, g_strstrip(q));
}

static GtkFlowBoxChild *first_visible(void)
{
	for (GtkWidget *c = gtk_widget_get_first_child(flow); c; c = gtk_widget_get_next_sibling(c))
		if (gtk_widget_get_child_visible(c) && gtk_widget_get_visible(c) && gtk_flow_box_child_get_index(GTK_FLOW_BOX_CHILD(c)) >= 0 &&
		    filter(GTK_FLOW_BOX_CHILD(c), NULL))
			return GTK_FLOW_BOX_CHILD(c);
	return NULL;
}

static void on_search(GtkSearchEntry *e, gpointer d)
{
	gtk_flow_box_invalidate_filter(GTK_FLOW_BOX(flow));
	GtkFlowBoxChild *c = first_visible();
	if (c)
		gtk_flow_box_select_child(GTK_FLOW_BOX(flow), c);
	else
		gtk_flow_box_unselect_all(GTK_FLOW_BOX(flow));
}

static void on_enter(GtkSearchEntry *e, gpointer d)
{
	GList *sel = gtk_flow_box_get_selected_children(GTK_FLOW_BOX(flow));
	GtkFlowBoxChild *c = sel ? sel->data : first_visible();
	g_list_free(sel);
	if (c)
		launch(g_object_get_data(G_OBJECT(c), "app"));
}

static void on_activated(GtkFlowBox *box, GtkFlowBoxChild *child, gpointer d)
{
	launch(g_object_get_data(G_OBJECT(child), "app"));
}

static gboolean on_key(GtkEventControllerKey *k, guint keyval, guint code, GdkModifierType mods, gpointer d)
{
	if (keyval == GDK_KEY_Escape) {
		close_pad();
		return TRUE;
	}
	return FALSE;
}

static void on_backdrop(GtkGestureClick *g, int n, double x, double y, gpointer d)
{
	/* a click that no icon took: close */
	GtkWidget *w = gtk_widget_pick(win, x, y, GTK_PICK_DEFAULT);
	if (!w || !gtk_widget_get_ancestor(w, GTK_TYPE_FLOW_BOX_CHILD)) {
		if (!w || !gtk_widget_is_ancestor(w, search))
			close_pad();
	}
}

static gint by_name(gconstpointer a, gconstpointer b)
{
	return g_utf8_collate(g_app_info_get_name(*(GAppInfo **)a), g_app_info_get_name(*(GAppInfo **)b));
}

static GtkWidget *app_tile(GAppInfo *a)
{
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 8);
	gtk_widget_add_css_class(box, "app");
	GIcon *gi = g_app_info_get_icon(a);
	GtkWidget *img = gi ? gtk_image_new_from_gicon(gi) : gtk_image_new_from_icon_name("application-x-executable");
	gtk_image_set_pixel_size(GTK_IMAGE(img), 64);
	gtk_box_append(GTK_BOX(box), img);
	GtkWidget *l = gtk_label_new(g_app_info_get_name(a));
	gtk_label_set_ellipsize(GTK_LABEL(l), PANGO_ELLIPSIZE_END);
	gtk_label_set_max_width_chars(GTK_LABEL(l), 14);
	gtk_label_set_justify(GTK_LABEL(l), GTK_JUSTIFY_CENTER);
	gtk_box_append(GTK_BOX(box), l);
	const char *desc = g_app_info_get_description(a);
	if (desc)
		gtk_widget_set_tooltip_text(box, desc);
	return box;
}

static void activate(GtkApplication *app, gpointer d)
{
	if (win) { /* opened again while open: close */
		close_pad();
		return;
	}
	zx_theme_init();
	apps = g_ptr_array_new_with_free_func(g_object_unref);
	GList *all = g_app_info_get_all();
	for (GList *l = all; l; l = l->next) {
		GAppInfo *a = l->data;
		const char *id = g_app_info_get_id(a);
		if (g_app_info_should_show(a) && !(id && g_str_has_prefix(id, "zurbax-agent-")))
			g_ptr_array_add(apps, g_object_ref(a));
	}
	g_list_free_full(all, g_object_unref);
	g_ptr_array_sort(apps, by_name);

	win = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(win), "zurbax-launchpad");
	gtk_widget_add_css_class(win, "zx-launchpad");
	gtk_window_set_decorated(GTK_WINDOW(win), FALSE);
#ifdef HAVE_LAYER_SHELL
	gtk_layer_init_for_window(GTK_WINDOW(win));
	gtk_layer_set_namespace(GTK_WINDOW(win), "zurbax-launchpad");
	gtk_layer_set_layer(GTK_WINDOW(win), GTK_LAYER_SHELL_LAYER_OVERLAY);
	gtk_layer_set_keyboard_mode(GTK_WINDOW(win), GTK_LAYER_SHELL_KEYBOARD_MODE_EXCLUSIVE);
	gtk_layer_set_exclusive_zone(GTK_WINDOW(win), -1);
	for (int e = 0; e < 4; e++)
		gtk_layer_set_anchor(GTK_WINDOW(win), e, TRUE);
#else
	gtk_window_fullscreen(GTK_WINDOW(win));
#endif

	GtkWidget *outer = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(outer, "pad");
	search = gtk_search_entry_new();
	gtk_search_entry_set_placeholder_text(GTK_SEARCH_ENTRY(search), "Search");
	gtk_widget_add_css_class(search, "pad-search");
	gtk_widget_set_halign(search, GTK_ALIGN_CENTER);
	gtk_widget_set_size_request(search, 340, -1);
	g_signal_connect(search, "search-changed", G_CALLBACK(on_search), NULL);
	g_signal_connect(search, "activate", G_CALLBACK(on_enter), NULL);
	gtk_box_append(GTK_BOX(outer), search);

	flow = gtk_flow_box_new();
	gtk_widget_add_css_class(flow, "pad-grid");
	gtk_flow_box_set_homogeneous(GTK_FLOW_BOX(flow), TRUE);
	gtk_flow_box_set_min_children_per_line(GTK_FLOW_BOX(flow), 4);
	gtk_flow_box_set_max_children_per_line(GTK_FLOW_BOX(flow), 7);
	gtk_flow_box_set_row_spacing(GTK_FLOW_BOX(flow), 18);
	gtk_flow_box_set_column_spacing(GTK_FLOW_BOX(flow), 18);
	gtk_flow_box_set_activate_on_single_click(GTK_FLOW_BOX(flow), TRUE);
	gtk_flow_box_set_selection_mode(GTK_FLOW_BOX(flow), GTK_SELECTION_SINGLE);
	gtk_flow_box_set_filter_func(GTK_FLOW_BOX(flow), filter, NULL, NULL);
	gtk_widget_set_valign(flow, GTK_ALIGN_START);
	g_signal_connect(flow, "child-activated", G_CALLBACK(on_activated), NULL);
	for (guint i = 0; i < apps->len; i++) {
		GAppInfo *a = g_ptr_array_index(apps, i);
		GtkWidget *child = gtk_flow_box_child_new();
		gtk_flow_box_child_set_child(GTK_FLOW_BOX_CHILD(child), app_tile(a));
		g_object_set_data(G_OBJECT(child), "app", a);
		gtk_flow_box_append(GTK_FLOW_BOX(flow), child);
	}
	GtkWidget *clamp = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 0);
	gtk_widget_set_halign(clamp, GTK_ALIGN_CENTER);
	gtk_widget_set_size_request(flow, 980, -1);
	gtk_box_append(GTK_BOX(clamp), flow);
	GtkWidget *scroll = gtk_scrolled_window_new();
	gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(scroll), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
	gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(scroll), clamp);
	gtk_widget_set_vexpand(scroll, TRUE);
	gtk_box_append(GTK_BOX(outer), scroll);
	gtk_window_set_child(GTK_WINDOW(win), outer);

	GtkEventController *k = gtk_event_controller_key_new();
	gtk_event_controller_set_propagation_phase(k, GTK_PHASE_CAPTURE);
	g_signal_connect(k, "key-pressed", G_CALLBACK(on_key), NULL);
	gtk_widget_add_controller(win, k);
	GtkGesture *bg = gtk_gesture_click_new();
	g_signal_connect(bg, "released", G_CALLBACK(on_backdrop), NULL);
	gtk_widget_add_controller(win, GTK_EVENT_CONTROLLER(bg));

	gtk_window_present(GTK_WINDOW(win));
	gtk_widget_grab_focus(search);
	g_printerr("zurbax-launchpad: %u apps\n", apps->len);
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Launchpad", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	return g_application_run(G_APPLICATION(app), argc, argv);
}
