Windows USB stick, made with Zurbax OS
=====================================

Start the PC from this stick (in the boot menu, usually F12, F11, F8 or Esc
right after turning it on) and install Windows as usual. It starts on any
UEFI PC, with Secure Boot on.

What Zurbax added (Microsoft's own files are unchanged):
  autounattend.xml         Windows Setup's answer file: the options you ticked
  sources\$OEM$\...        scripts Windows runs at the first sign-in, and the
                           Zurbax wallpaper

At the first sign-in Windows gets the Zurbax look right away (dark, the
Zurbax red, a calm taskbar, the Zurbax wallpaper). With the internet on, it
then installs the dock and menu bar (Seelen UI), Spotlight-style search
(Flow Launcher, Alt+Space) and file preview on the space bar (QuickLook),
and removes Windows' extra apps. Without the internet it does that at a
later sign-in. Logs: %LOCALAPPDATA%\zurbax-*.log

A local account with no password signs in the first time; Windows asks you
to choose a password at the next sign-in.

You still need a Windows licence to activate Windows.
