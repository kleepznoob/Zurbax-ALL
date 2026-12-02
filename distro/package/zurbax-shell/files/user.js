// Firefox preferences for the profile that renders the Zurbax shell.
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.sessionstore.max_resumed_crashes", 0);
user_pref("browser.tabs.closeWindowWithLastTab", false);
user_pref("browser.tabs.warnOnClose", false);
user_pref("browser.gesture.swipe.left", "");
user_pref("browser.gesture.swipe.right", "");
user_pref("browser.gesture.pinch.in", "");
user_pref("browser.gesture.pinch.out", "");
user_pref("apz.allow_zooming", false);
user_pref("apz.overscroll.enabled", false);
user_pref("general.autoScroll", false);
user_pref("middlemouse.paste", false);
user_pref("ui.key.menuAccessKeyFocuses", false);
user_pref("permissions.default.shortcuts", 2);
user_pref("dom.disable_beforeunload", false);
// GPU use is auto-detected (forcing it broke machines without a working GPU).
user_pref("widget.wayland.vsync.enabled", true);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("app.update.enabled", false);
user_pref("app.normandy.enabled", false);
user_pref("extensions.pocket.enabled", false);
user_pref("browser.newtabpage.enabled", false);
user_pref("network.captive-portal-service.enabled", false);
user_pref("network.connectivity-service.enabled", false);
user_pref("browser.safebrowsing.malware.enabled", false);
user_pref("browser.safebrowsing.phishing.enabled", false);
user_pref("browser.safebrowsing.downloads.enabled", false);
user_pref("signon.rememberSignons", false);
user_pref("media.autoplay.default", 0);
user_pref("browser.download.useDownloadDir", true);
// Firefox 13x+ first-run terms/onboarding screens must never cover the shell.
user_pref("browser.preonboarding.enabled", false);
user_pref("termsofuse.bypassNotification", true);
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
user_pref("trailhead.firstrun.didSeeAboutWelcome", true);
// Tell pages the system is dark (the shell follows it when set to "auto").
user_pref("layout.css.prefers-color-scheme.content-override", 0);
user_pref("ui.systemUsesDarkTheme", 1);

// No white or grey flash while the shell page loads: paint the window in the
// desktop colour from the first frame.
user_pref("browser.display.background_color", "#12121a");
user_pref("browser.display.background_color.dark", "#12121a");
user_pref("browser.startup.blankWindow", false);
user_pref("browser.startup.preXulSkeletonUI", false);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
