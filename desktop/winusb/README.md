# Make a Windows USB (parked, not built yet)

Started on 2026-12-21, then set aside: the stick writer and the Windows-side
scripts are written, the app window (GTK 4) is not, and nothing here is
built or installed into Zurbax OS yet.

- `zurbax-winusb-write`: run as root (through pkexec) by the app; erases the
  chosen USB stick, makes one FAT32 partition, copies an official Windows ISO
  (splitting `install.wim` over 4 GB with wimlib), and writes
  `autounattend.xml` for the chosen options: skip the TPM/Secure Boot/RAM/CPU
  checks, a local account, no ads/Copilot/Recall/telemetry, skip the privacy
  pages, the Zurbax look.
- `windows/`: what Windows runs at the first sign-in: dark with the Zurbax
  red, a calm taskbar, the Zurbax wallpaper; then (with the internet, retried
  at each sign-in) the extra apps removed and Seelen UI (dock and menu bar),
  Flow Launcher (Spotlight-style search) and QuickLook installed with winget.

To finish: the GTK 4 window (pick ISO, pick stick, options, confirm, progress),
a polkit action for the writer, `wimlib-utils` and `dosfstools` in the image,
a launcher entry and a desktop file; test the writer on a loop device.
