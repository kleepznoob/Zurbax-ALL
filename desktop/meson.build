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

common = static_library('zx', 'common/zx.c', c_args: args, dependencies: deps)

foreach prog : ['bar', 'launcher', 'setup']
  executable('zurbax-' + prog, prog / 'main.c',
    c_args: args, dependencies: deps, link_with: common,
    include_directories: include_directories('common'), install: true)
endforeach
