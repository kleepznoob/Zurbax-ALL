/*
 * zinit - the Zurbax OS init system and service supervisor.
 *
 * As PID 1 it:
 *   1. mounts the API filesystems (/proc, /sys, /dev, /run, ...)
 *   2. runs /etc/zinit/boot (one-shot boot script)
 *   3. starts and supervises every executable in /etc/zinit/services/,
 *      in name order, restarting crashed services with a back-off
 *   4. on SIGTERM (poweroff), SIGINT (reboot, also Ctrl+Alt+Del) or
 *      SIGUSR2 (halt) stops services, runs /etc/zinit/shutdown, kills
 *      what is left, syncs, unmounts and powers off / reboots.
 *
 * Invoked as "zctl" (or with argv[1]) it is a small control client:
 *   zctl poweroff | reboot | halt | status | restart <svc> | stop <svc>
 *   | start <svc>
 * Service control goes through files in /run/zinit (a request file plus
 * SIGHUP to PID 1), so no socket protocol is needed.
 */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define SVC_DIR   "/etc/zinit/services"
#define BOOT_SCR  "/etc/zinit/boot"
#define DOWN_SCR  "/etc/zinit/shutdown"
#define RUN_DIR   "/run/zinit"
#define MAX_SVC   64

struct svc {
	char name[64];
	pid_t pid;
	int enabled;          /* 0 = stopped by admin */
	int restarts;         /* consecutive fast failures */
	time_t started;
	time_t next_start;    /* back-off: do not start before this */
};

static struct svc svcs[MAX_SVC];
static int nsvc;
static volatile sig_atomic_t got_chld, got_hup, want_down;

static void logmsg(const char *fmt, ...)
{
	char buf[512];
	va_list ap;
	int fd, n;

	va_start(ap, fmt);
	n = vsnprintf(buf, sizeof(buf) - 1, fmt, ap);
	va_end(ap);
	if (n < 0)
		return;
	if (n > (int)sizeof(buf) - 2)
		n = sizeof(buf) - 2;
	buf[n++] = '\n';
	/* Visible boot text on the screen, in Zurbax yellow. */
	fd = open("/dev/console", O_WRONLY | O_NOCTTY | O_CLOEXEC | O_NONBLOCK);
	if (fd >= 0) {
		dprintf(fd, "\033[1;33m[ zinit ]\033[0m %.*s", n, buf);
		close(fd);
	}
	fd = open("/dev/kmsg", O_WRONLY | O_CLOEXEC);
	if (fd >= 0) {
		/* "<6>" = KERN_INFO */
		dprintf(fd, "<6>zinit: %.*s", n, buf);
		close(fd);
	} else {
		dprintf(2, "zinit: %.*s", n, buf);
	}
}

static void on_signal(int sig)
{
	switch (sig) {
	case SIGCHLD: got_chld = 1; break;
	case SIGHUP:  got_hup = 1; break;
	case SIGTERM: want_down = RB_POWER_OFF; break;
	case SIGINT:  want_down = RB_AUTOBOOT; break;
	case SIGUSR2: want_down = RB_HALT_SYSTEM; break;
	}
}

static void mnt(const char *src, const char *dst, const char *type,
		unsigned long flags, const char *data)
{
	mkdir(dst, 0755);
	if (mount(src, dst, type, flags, data) < 0 && errno != EBUSY)
		logmsg("mount %s on %s failed: %s", type, dst, strerror(errno));
}

static void mount_api(void)
{
	mnt("proc", "/proc", "proc", MS_NOSUID | MS_NOEXEC | MS_NODEV, NULL);
	mnt("sysfs", "/sys", "sysfs", MS_NOSUID | MS_NOEXEC | MS_NODEV, NULL);
	mnt("devtmpfs", "/dev", "devtmpfs", MS_NOSUID, "mode=0755");
	mnt("devpts", "/dev/pts", "devpts", MS_NOSUID | MS_NOEXEC, "gid=5,mode=0620,ptmxmode=0666");
	mnt("tmpfs", "/dev/shm", "tmpfs", MS_NOSUID | MS_NODEV, "mode=1777");
	mnt("tmpfs", "/run", "tmpfs", MS_NOSUID | MS_NODEV, "mode=0755");
	mnt("tmpfs", "/tmp", "tmpfs", MS_NOSUID | MS_NODEV, "mode=1777");
	mnt("cgroup2", "/sys/fs/cgroup", "cgroup2", MS_NOSUID | MS_NOEXEC | MS_NODEV, NULL);
	mkdir(RUN_DIR, 0755);
}

/* Run a program and wait for it (used for boot/shutdown scripts). */
static int run_wait(const char *path)
{
	pid_t pid;
	int st = 0;

	if (access(path, X_OK) != 0)
		return 0;
	pid = fork();
	if (pid < 0)
		return -1;
	if (pid == 0) {
		sigset_t all;
		sigemptyset(&all);
		sigprocmask(SIG_SETMASK, &all, NULL);
		setsid();
		execl(path, path, (char *)NULL);
		_exit(127);
	}
	while (waitpid(pid, &st, 0) < 0 && errno == EINTR)
		;
	return st;
}

static void load_services(void)
{
	struct dirent **ents;
	int n, i;

	nsvc = 0;
	n = scandir(SVC_DIR, &ents, NULL, alphasort);
	if (n < 0) {
		logmsg("no service directory %s", SVC_DIR);
		return;
	}
	for (i = 0; i < n; i++) {
		char p[512];
		struct stat sb;

		if (ents[i]->d_name[0] != '.' && nsvc < MAX_SVC &&
		    strlen(ents[i]->d_name) < sizeof(svcs[0].name)) {
			snprintf(p, sizeof(p), SVC_DIR "/%s", ents[i]->d_name);
			if (stat(p, &sb) == 0 && S_ISREG(sb.st_mode) && (sb.st_mode & 0111)) {
				memset(&svcs[nsvc], 0, sizeof(svcs[nsvc]));
				strcpy(svcs[nsvc].name, ents[i]->d_name);
				svcs[nsvc].enabled = 1;
				nsvc++;
			}
		}
		free(ents[i]);
	}
	free(ents);
}

static void write_state(struct svc *s)
{
	char p[256];
	FILE *f;

	snprintf(p, sizeof(p), RUN_DIR "/%s.state", s->name);
	f = fopen(p, "w");
	if (!f)
		return;
	fprintf(f, "%s %d %d\n", s->pid > 0 ? "running" : (s->enabled ? "waiting" : "stopped"),
		(int)s->pid, s->restarts);
	fclose(f);
}

static void start_svc(struct svc *s)
{
	char path[512];
	pid_t pid;

	snprintf(path, sizeof(path), SVC_DIR "/%.63s", s->name);
	pid = fork();
	if (pid < 0) {
		logmsg("fork for %s failed", s->name);
		s->next_start = time(NULL) + 5;
		return;
	}
	if (pid == 0) {
		sigset_t all;
		int fd;

		sigemptyset(&all);
		sigprocmask(SIG_SETMASK, &all, NULL);
		setsid();
		fd = open("/dev/null", O_RDWR);
		if (fd >= 0) {
			dup2(fd, 0);
			if (fd > 2)
				close(fd);
		}
		execl(path, path, (char *)NULL);
		_exit(127);
	}
	s->pid = pid;
	s->started = time(NULL);
	logmsg("started %s (pid %d)", s->name, (int)pid);
	write_state(s);
}

static void reap(void)
{
	pid_t pid;
	int st, i;

	while ((pid = waitpid(-1, &st, WNOHANG)) > 0) {
		for (i = 0; i < nsvc; i++) {
			struct svc *s = &svcs[i];
			time_t now;
			int delay;

			if (s->pid != pid)
				continue;
			s->pid = 0;
			now = time(NULL);
			/* A service that ran >30s is considered healthy again. */
			if (now - s->started > 30)
				s->restarts = 0;
			else
				s->restarts++;
			delay = s->restarts < 1 ? 1 : (s->restarts > 5 ? 30 : 1 << s->restarts);
			s->next_start = now + delay;
			logmsg("%s exited (status %d), restart in %ds", s->name,
			       WIFEXITED(st) ? WEXITSTATUS(st) : -WTERMSIG(st), delay);
			write_state(s);
		}
	}
}

static struct svc *find_svc(const char *name)
{
	int i;

	for (i = 0; i < nsvc; i++)
		if (strcmp(svcs[i].name, name) == 0)
			return &svcs[i];
	return NULL;
}

/* Process "/run/zinit/request" written by zctl: "<verb> <service>\n". */
static void handle_request(void)
{
	char line[160], verb[16], name[64];
	FILE *f = fopen(RUN_DIR "/request", "r");
	struct svc *s;

	if (!f)
		return;
	while (fgets(line, sizeof(line), f)) {
		if (sscanf(line, "%15s %63s", verb, name) != 2)
			continue;
		s = find_svc(name);
		if (!s) {
			logmsg("request for unknown service %s", name);
			continue;
		}
		if (strcmp(verb, "stop") == 0) {
			s->enabled = 0;
			if (s->pid > 0)
				kill(-s->pid, SIGTERM);
		} else if (strcmp(verb, "start") == 0) {
			s->enabled = 1;
			s->restarts = 0;
			s->next_start = 0;
		} else if (strcmp(verb, "restart") == 0) {
			s->enabled = 1;
			s->restarts = 0;
			s->next_start = 0;
			if (s->pid > 0)
				kill(-s->pid, SIGTERM);
		}
		write_state(s);
	}
	fclose(f);
	unlink(RUN_DIR "/request");
}

static void umount_all(void)
{
	/* Read mounts, unmount in reverse; remount anything busy read-only. */
	char *mnts[256];
	int n = 0, i;
	char line[1024];
	FILE *f = fopen("/proc/self/mounts", "r");

	if (!f)
		return;
	while (n < 256 && fgets(line, sizeof(line), f)) {
		char dev[256], dir[512];
		if (sscanf(line, "%255s %511s", dev, dir) == 2)
			mnts[n++] = strdup(dir);
	}
	fclose(f);
	for (i = n - 1; i >= 0; i--) {
		const char *d = mnts[i];
		if (!d)
			continue;
		if (strcmp(d, "/") && strcmp(d, "/proc") && strcmp(d, "/sys") &&
		    strcmp(d, "/dev") && umount2(d, 0) < 0)
			umount2(d, MNT_DETACH);
		free(mnts[i]);
	}
	mount(NULL, "/", NULL, MS_REMOUNT | MS_RDONLY, NULL);
}

static void shutdown_system(int how)
{
	int i, t;

	logmsg("system going down");
	for (i = nsvc - 1; i >= 0; i--) {
		svcs[i].enabled = 0;
		if (svcs[i].pid > 0)
			kill(-svcs[i].pid, SIGTERM);
	}
	/* Give services up to 5 s to exit. */
	for (t = 0; t < 50; t++) {
		int alive = 0;
		reap();
		for (i = 0; i < nsvc; i++)
			if (svcs[i].pid > 0)
				alive = 1;
		if (!alive)
			break;
		usleep(100000);
	}
	run_wait(DOWN_SCR);
	kill(-1, SIGTERM);
	sleep(1);
	kill(-1, SIGKILL);
	while (waitpid(-1, NULL, WNOHANG) > 0)
		;
	sync();
	umount_all();
	sync();
	reboot(how);
	/* reboot() only returns on error */
	for (;;)
		pause();
}

static int ctl(int argc, char **argv)
{
	const char *cmd = argc > 1 ? argv[1] : "status";

	if (!strcmp(cmd, "poweroff"))
		return kill(1, SIGTERM) ? perror("zctl"), 1 : 0;
	if (!strcmp(cmd, "reboot"))
		return kill(1, SIGINT) ? perror("zctl"), 1 : 0;
	if (!strcmp(cmd, "halt"))
		return kill(1, SIGUSR2) ? perror("zctl"), 1 : 0;
	if (!strcmp(cmd, "status")) {
		DIR *d = opendir(RUN_DIR);
		struct dirent *e;
		if (!d) {
			fprintf(stderr, "zctl: zinit is not running\n");
			return 1;
		}
		printf("%-24s %-8s %-7s %s\n", "SERVICE", "STATE", "PID", "FAILS");
		while ((e = readdir(d))) {
			char p[512], st[16];
			int pid, r;
			size_t l = strlen(e->d_name);
			FILE *f;
			if (l < 7 || strcmp(e->d_name + l - 6, ".state"))
				continue;
			snprintf(p, sizeof(p), RUN_DIR "/%s", e->d_name);
			f = fopen(p, "r");
			if (!f)
				continue;
			if (fscanf(f, "%15s %d %d", st, &pid, &r) == 3)
				printf("%-24.*s %-8s %-7d %d\n", (int)(l - 6), e->d_name, st, pid, r);
			fclose(f);
		}
		closedir(d);
		return 0;
	}
	if ((!strcmp(cmd, "start") || !strcmp(cmd, "stop") || !strcmp(cmd, "restart")) && argc > 2) {
		FILE *f;
		if (strchr(argv[2], '/') || strlen(argv[2]) > 63) {
			fprintf(stderr, "zctl: bad service name\n");
			return 1;
		}
		f = fopen(RUN_DIR "/request", "a");
		if (!f) {
			perror("zctl: " RUN_DIR "/request");
			return 1;
		}
		fprintf(f, "%s %s\n", cmd, argv[2]);
		fclose(f);
		return kill(1, SIGHUP) ? perror("zctl"), 1 : 0;
	}
	fprintf(stderr, "usage: zctl poweroff|reboot|halt|status|start|stop|restart <service>\n");
	return 2;
}

int main(int argc, char **argv)
{
	struct sigaction sa;
	sigset_t mask, old;
	const char *base = strrchr(argv[0], '/');

	base = base ? base + 1 : argv[0];
	if (getpid() != 1 || strcmp(base, "zctl") == 0)
		return ctl(argc, argv);

	umask(022);
	setsid();
	mount_api();
	logmsg("Zurbax OS is starting");

	memset(&sa, 0, sizeof(sa));
	sa.sa_handler = on_signal;
	sigemptyset(&sa.sa_mask);
	sigaction(SIGCHLD, &sa, NULL);
	sigaction(SIGHUP, &sa, NULL);
	sigaction(SIGTERM, &sa, NULL);
	sigaction(SIGINT, &sa, NULL);
	sigaction(SIGUSR2, &sa, NULL);
	/* Ctrl+Alt+Del sends SIGINT to PID 1 instead of instantly rebooting. */
	reboot(RB_DISABLE_CAD);

	run_wait(BOOT_SCR);
	load_services();

	sigemptyset(&mask);
	sigaddset(&mask, SIGCHLD);
	sigaddset(&mask, SIGHUP);
	sigaddset(&mask, SIGTERM);
	sigaddset(&mask, SIGINT);
	sigaddset(&mask, SIGUSR2);

	for (;;) {
		struct timespec ts = { 1, 0 };
		time_t now;
		int i;

		sigprocmask(SIG_BLOCK, &mask, &old);
		if (got_chld) {
			got_chld = 0;
			reap();
		}
		if (got_hup) {
			got_hup = 0;
			handle_request();
		}
		if (want_down) {
			int how = want_down;
			sigprocmask(SIG_SETMASK, &old, NULL);
			shutdown_system(how);
		}
		now = time(NULL);
		for (i = 0; i < nsvc; i++)
			if (svcs[i].enabled && svcs[i].pid == 0 && now >= svcs[i].next_start)
				start_svc(&svcs[i]);
		/* Wait for a signal or 1 s, whichever comes first. */
		ppoll(NULL, 0, &ts, &old);
		sigprocmask(SIG_SETMASK, &old, NULL);
	}
}
