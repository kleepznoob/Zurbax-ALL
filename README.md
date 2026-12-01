# Zurbax ALL

Home of **Zurbax OS** and every other Zurbax project.

| Folder | What it is |
| --- | --- |
| `index.html`, `site/` | The **Zurbax ALL** website: Pixel-style hub, ISO download, USB guide |
| `os/` | The **Zurbax shell**: the desktop of Zurbax OS. Also runs in any browser as the live preview at `/os/` |
| `distro/` | The **Zurbax OS** build: a Buildroot external tree that compiles the whole system from source on the Linux kernel |

## Zurbax OS

An original operating system on the Linux kernel. It is not based on another distro: the
system is compiled from source with Buildroot, with its own init system, desktop and tools.

- **zinit**, the init system and service supervisor (`distro/package/zinit`)
- **Zurbax shell**, a Pixel-style desktop (`os/`), rendered by Firefox in kiosk mode on top of
  sway (the window engine), connected to the system by **zurbax-hostd**
- Left taskbar (Hyprland-style); hover the **top middle** for the control center, the
  **bottom-right corner** for apps, the **right edge** for Claude in Firefox
- **Firefox** (official Mozilla build) preinstalled, updated by `zpkg update`
- **Zurbax Bridge** runs Windows apps: Wine 11 in WoW64 mode (32- and 64-bit apps), one bottle per app
- Commands: `zfetch` (custom fastfetch), `zurbax` (doctor, clean, wifi, brightness…), `zpkg`
  (package manager), `zbridge` (Windows apps), `zctl` (services/power), `zurbax-install`
- Apps: Settings, Files, Terminal, Firefox, Bridge, Zurbax Care, System Monitor, Notes, Clock, Calculator

### Build the ISO

Needs an x86_64 Linux build machine with the usual Buildroot host tools plus `mingw-w64`
(for Wine's Windows-side code). The first build takes several hours.

```bash
distro/build.sh
```

The ISO lands in `out/images/zurbax-os-1.0-x86_64.iso`, with a `.sha256` next to it.

### Shortcuts

| Keys | Action |
| --- | --- |
| Super | Apps |
| Super + A | Control center |
| Super + C | Claude panel |
| Ctrl + Alt + T | Terminal |
| Super + L | Lock |
| Alt + Tab | Switch windows |
| Ctrl + Alt + Backspace | Restart the shell if it ever hangs |

## The website

Static files, no build step. Serve the repo root with any web server. Put the ISO at
`downloads/zurbax-os-1.0-x86_64.iso` and a `downloads/release.json` like:

```json
{ "name": "Zurbax OS 1.0 \"Chill\"", "url": "downloads/zurbax-os-1.0-x86_64.iso", "size": 1900000000, "sha256": "…" }
```

## Licences

Zurbax code: MIT. Interface font Google Sans Flex: SIL Open Font License 1.1. Firefox is a
trademark of the Mozilla Foundation; Windows is a trademark of Microsoft. Bridge is powered by Wine (LGPL).
