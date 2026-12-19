# Zurbax desktop

The Zurbax OS desktop: sway (tiling, keyboard first) plus Zurbax's own native
programs, written in C with GTK 4 and gtk4-layer-shell.

| Program | What it is |
|---|---|
| `zurbax-bar` | Top bar: workspaces, clock, and icons for AI, Bluetooth, network, volume, system, battery, power |
| `zurbax-dock` | macOS-style dock on the left: Launchpad, kept apps, open apps (dot beside an open app, red for the one in front); right click to keep or remove; the list is in `~/.config/zurbax/dock` |
| `zurbax-launchpad` | Every app on one full screen with search, like macOS Launchpad |
| `zurbax-desktop` | The desktop's top-left corner: the time in dot-matrix digits, a greeting and the date |
| `zurbax-launcher` | Apps, actions and settings; `> cmd` runs a command, `? question` asks the AI agent; modes: `power`, `themes`, `keys`, `agents` |
| `zurbax-setup` | First-boot setup: network, theme, apps and developer tools (Flathub), AI agents |
| `scripts/zurbax-theme` | Colour themes (Zurbax, Tokyo Night, Catppuccin, Gruvbox, Nord) for the bar, launcher, sway, foot, mako and swaylock |
| `scripts/zurbax-agent` | AI coding agents per user: Claude Code, Codex, Gemini CLI, opencode, Ollama |
| `scripts/zurbax-install-queue` | Installs what setup queued, with a notification for each |

Notifications, lock and idle are mako, swaylock and swayidle; the terminal is foot.

## Build

```sh
meson setup build --prefix=/usr -Dlayer_shell=enabled
ninja -C build && sudo meson install -C build
```

Needs `gtk4-devel`, `gtk4-layer-shell-devel` and `json-glib-devel`; the
installer (`installer/`, for the install USB) also `gtk3-devel` and `libxcrypt-devel`. Without
layer-shell (`-Dlayer_shell=disabled`) the bar and launcher are ordinary
windows, which is only useful for testing.

## Keys

`Super+Space` launcher · `Super+Return` terminal · `Super+C` VS Code ·
`Super+B` browser · `Super+E` files · `Super+A` AI agent · `Super+1…9`
workspaces · `Super+W` close · `Super+F` full screen · `Super+V` float ·
`Super+K` all shortcuts · `Super+Ctrl+T` theme · `Super+Escape` power.
