/*
 * zurbax-checkpass - verify the CALLING user's password for the lock screen.
 * Installed setuid root (it must read /etc/shadow). It only ever checks the
 * password of the real uid that ran it, reads the password from stdin and
 * answers with the exit status (0 = correct, 1 = wrong, 2 = error).
 * A failed attempt costs 2 seconds, so guessing is slow.
 */
#define _GNU_SOURCE
#include <crypt.h>
#include <pwd.h>
#include <shadow.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(void)
{
	char buf[513];
	struct passwd *pw;
	struct spwd *sp;
	const char *hash, *got;
	size_t n;
	int ok;

	pw = getpwuid(getuid());
	if (!pw)
		return 2;
	if (!fgets(buf, sizeof(buf), stdin))
		return 2;
	n = strcspn(buf, "\n");
	buf[n] = '\0';
	sp = getspnam(pw->pw_name);
	hash = sp ? sp->sp_pwdp : pw->pw_passwd;
	/* Drop root as soon as the hash has been read. */
	if (setgid(getgid()) || setuid(getuid()))
		return 2;
	if (!hash || !*hash || hash[0] == '!' || hash[0] == '*') {
		explicit_bzero(buf, sizeof(buf));
		return 1;
	}
	got = crypt(buf, hash);
	explicit_bzero(buf, sizeof(buf));
	ok = got && strlen(got) == strlen(hash) && strcmp(got, hash) == 0;
	if (!ok)
		sleep(2);
	return ok ? 0 : 1;
}
