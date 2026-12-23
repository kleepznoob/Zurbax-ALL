# Zurbax desktop: native C programs (GTK 4, layer-shell) on sway.
project('zurbax-desktop', 'c', version: '1.0', default_options: ['c_std=gnu11', 'warning_level=2', 'buildtype=release'])

gtk = dependency('gtk4', version: '>= 4.10')
gio_unix = dependency('gio-unix-2.0')
json = dependency('json-glib-1.0')
layer_shell = dependency('gtk4-layer-shell-0', required: get_option('layer_shell'))

datadir = get_option('prefix') / get_option('datadir') / 'zurbax'
args = ['-DZX_DATADIR="' + datadir + '"', '-Wno-unused-parameter', '-Wno-deprecated-declarations', '-Wno-missing-field-initializers']
deps = [gtk, gio_unix, json]
if layer_shell.found()
  args += '-DHAVE_LAYER_SHELL'
  deps += layer_shell
endif

m = meson.get_compiler('c').find_library('m', required: false)
deps += m
common = static_library('zx', 'common/zx.c', 'common/wm.c', c_args: args, dependencies: deps)

foreach prog : ['bar', 'dock', 'launchpad', 'launcher', 'setup']
  executable('zurbax-' + prog, prog / 'main.c',
    c_args: args, dependencies: deps, link_with: common,
    include_directories: include_directories('common'), install: true)
endforeach

# the clock, greeting and shortcut icons in the desktop's corners
executable('zurbax-desktop', 'corners/main.c',
  c_args: args, dependencies: deps, link_with: common,
  include_directories: include_directories('common'), install: true)

# The installer runs on the install USB, in Fedora's installer environment,
# which carries GTK 3 (not 4). It is a separate, self-contained program.
gtk3 = dependency('gtk+-3.0', required: get_option('installer'))
libcrypt = dependency('libcrypt', required: get_option('installer'))
if gtk3.found() and libcrypt.found()
  executable('zurbax-installer', 'installer/main.c',
    c_args: ['-Wno-unused-parameter', '-Wno-deprecated-declarations', '-Wno-missing-field-initializers'],
    dependencies: [gtk3, libcrypt, dependency('gio-2.0')], link_args: ['-lm'],
    install: true, install_dir: get_option('libexecdir') / 'zurbax')
endif
