# ~/.bashrc - Zurbax OS
[ -f /etc/profile.d/zurbax.sh ] && . /etc/profile.d/zurbax.sh
# Say hi in new terminal windows
case "$-" in *i*) [ -z "$ZURBAX_GREETED" ] && export ZURBAX_GREETED=1 && zfetch ;; esac
