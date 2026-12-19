/* zurbax-desktop: the corner of the desktop, behind the windows.
 *
 * Top left: the time in big dot-matrix digits (hours over minutes), a
 * greeting and the date. One per monitor. */
#include "zx.h"
#include <string.h>
#ifdef HAVE_LAYER_SHELL
#include <gtk4-layer-shell.h>
#endif

/* 5×7 dot digits, one row per byte, high bit on the left */
static const guint8 DIGITS[10][7] = {
	{ 0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e }, /* 0 */
	{ 0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e }, /* 1 */
	{ 0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f }, /* 2 */
	{ 0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e }, /* 3 */
	{ 0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02 }, /* 4 */
	{ 0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e }, /* 5 */
	{ 0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e }, /* 6 */
	{ 0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08 }, /* 7 */
	{ 0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e }, /* 8 */
	{ 0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c }, /* 9 */
};
#define PITCH 17.0
#define DOT 6.0

typedef struct { GtkWidget *dots, *greeting, *date; } Clock;
static GPtrArray *clocks;
static int shown_minute = -1;

static void draw_digit(cairo_t *cr, int d, double x0, double y0)
{
	for (int r = 0; r < 7; r++)
		for (int c = 0; c < 5; c++)
			if (DIGITS[d][r] & (0x10 >> c)) {
				cairo_new_sub_path(cr);
				cairo_arc(cr, x0 + c * PITCH + PITCH / 2, y0 + r * PITCH + PITCH / 2, DOT, 0, 2 * G_PI);
			}
}

static void draw_dots(GtkDrawingArea *area, cairo_t *cr, int w, int h, gpointer data)
{
	g_autoptr(GDateTime) now = g_date_time_new_now_local();
	int hh = g_date_time_get_hour(now), mm = g_date_time_get_minute(now);
	GdkRGBA fg;
	gtk_widget_get_color(GTK_WIDGET(area), &fg);
	gdk_cairo_set_source_rgba(cr, &fg);
	/* hours on top, minutes below; each row is two digits a dot apart */
	draw_digit(cr, hh / 10, 0, 0);
	draw_digit(cr, hh % 10, 6 * PITCH, 0);
	draw_digit(cr, mm / 10, 0, 9 * PITCH);
	draw_digit(cr, mm % 10, 6 * PITCH, 9 * PITCH);
	cairo_fill(cr);
}

static char *greeting_text(GDateTime *now)
{
	int h = g_date_time_get_hour(now);
	const char *part = h < 5 ? "GOOD NIGHT" : h < 12 ? "GOOD MORNING" : h < 18 ? "GOOD AFTERNOON" : "GOOD EVENING";
	const char *real = g_get_real_name();
	g_autofree char *first = NULL;
	if (real && *real && !g_str_equal(real, "Unknown")) {
		first = g_strdup(real);
		char *sp = strchr(first, ' ');
		if (sp)
			*sp = '\0';
	} else {
		first = g_strdup(g_get_user_name());
	}
	g_autofree char *up = g_utf8_strup(first, -1);
	return g_strdup_printf("%s, %s", part, up);
}

static gboolean tick(gpointer d)
{
	g_autoptr(GDateTime) now = g_date_time_new_now_local();
	int minute = g_date_time_get_hour(now) * 60 + g_date_time_get_minute(now);
	if (minute == shown_minute)
		return G_SOURCE_CONTINUE;
	shown_minute = minute;
	g_autofree char *greet = greeting_text(now);
	g_autofree char *date = g_date_time_format(now, "%A, %B %-d");
	g_autofree char *date_up = g_utf8_strup(date, -1);
	for (guint i = 0; i < clocks->len; i++) {
		Clock *c = g_ptr_array_index(clocks, i);
		gtk_widget_queue_draw(c->dots);
		gtk_label_set_text(GTK_LABEL(c->greeting), greet);
		gtk_label_set_text(GTK_LABEL(c->date), date_up);
	}
	return G_SOURCE_CONTINUE;
}

/* ---------------------------------------------------------------- windows */

static GtkWidget *corner_window(GtkApplication *app, GdkMonitor *monitor, const char *name, gboolean right)
{
	GtkWidget *win = gtk_application_window_new(app);
	gtk_window_set_title(GTK_WINDOW(win), name);
	gtk_widget_add_css_class(win, "zx-desk");
	gtk_window_set_decorated(GTK_WINDOW(win), FALSE);
#ifdef HAVE_LAYER_SHELL
	gtk_layer_init_for_window(GTK_WINDOW(win));
	gtk_layer_set_namespace(GTK_WINDOW(win), "zurbax-desktop");
	gtk_layer_set_layer(GTK_WINDOW(win), GTK_LAYER_SHELL_LAYER_BOTTOM);
	gtk_layer_set_monitor(GTK_WINDOW(win), monitor);
	gtk_layer_set_anchor(GTK_WINDOW(win), GTK_LAYER_SHELL_EDGE_TOP, TRUE);
	gtk_layer_set_anchor(GTK_WINDOW(win), right ? GTK_LAYER_SHELL_EDGE_RIGHT : GTK_LAYER_SHELL_EDGE_LEFT, TRUE);
	gtk_layer_set_margin(GTK_WINDOW(win), GTK_LAYER_SHELL_EDGE_TOP, 26);
	gtk_layer_set_margin(GTK_WINDOW(win), right ? GTK_LAYER_SHELL_EDGE_RIGHT : GTK_LAYER_SHELL_EDGE_LEFT, 34);
#endif
	return win;
}

static void corners_new(GtkApplication *app, GdkMonitor *monitor)
{
	/* top left: the clock */
	GtkWidget *cw = corner_window(app, monitor, "zurbax-desktop-clock", FALSE);
	GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
	gtk_widget_add_css_class(box, "clock");
	Clock *c = g_new0(Clock, 1);
	c->dots = gtk_drawing_area_new();
	gtk_widget_add_css_class(c->dots, "dots");
	gtk_drawing_area_set_content_width(GTK_DRAWING_AREA(c->dots), (int)(11 * PITCH));
	gtk_drawing_area_set_content_height(GTK_DRAWING_AREA(c->dots), (int)(16 * PITCH));
	gtk_drawing_area_set_draw_func(GTK_DRAWING_AREA(c->dots), draw_dots, NULL, NULL);
	gtk_widget_set_halign(c->dots, GTK_ALIGN_START);
	gtk_box_append(GTK_BOX(box), c->dots);
	GtkWidget *g = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 10);
	gtk_widget_add_css_class(g, "greet-row");
	GtkWidget *dot = gtk_label_new("●");
	gtk_widget_add_css_class(dot, "live");
	gtk_box_append(GTK_BOX(g), dot);
	c->greeting = gtk_label_new("");
	gtk_widget_add_css_class(c->greeting, "greeting");
	gtk_box_append(GTK_BOX(g), c->greeting);
	gtk_box_append(GTK_BOX(box), g);
	c->date = gtk_label_new("");
	gtk_widget_add_css_class(c->date, "date");
	gtk_label_set_xalign(GTK_LABEL(c->date), 0);
	gtk_box_append(GTK_BOX(box), c->date);
	gtk_window_set_child(GTK_WINDOW(cw), box);
	g_ptr_array_add(clocks, c);
	gtk_window_present(GTK_WINDOW(cw));

}

static void activate(GtkApplication *app, gpointer data)
{
	if (clocks)
		return;
	zx_theme_init();
	clocks = g_ptr_array_new();
	GListModel *monitors = gdk_display_get_monitors(gdk_display_get_default());
	for (guint i = 0; i < g_list_model_get_n_items(monitors); i++) {
		g_autoptr(GdkMonitor) m = g_list_model_get_item(monitors, i);
		corners_new(app, m);
	}
	tick(NULL);
	g_timeout_add_seconds(1, tick, NULL);
	g_printerr("zurbax-desktop: ready\n");
}

int main(int argc, char **argv)
{
	g_autoptr(GtkApplication) app = gtk_application_new("org.zurbax.Desktop", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	return g_application_run(G_APPLICATION(app), argc, argv);
}
