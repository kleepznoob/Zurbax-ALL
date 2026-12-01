# Zurbax OS shell environment
export EDITOR=nano
export PAGER=less
export LESS=-R
if [ -n "$BASH_VERSION" ]; then
	PS1='\[\e[1;38;5;220m\]\u@\h\[\e[0m\]:\[\e[1;38;5;214m\]\w\[\e[0m\]\$ '
	alias ls='ls --color=auto' ll='ls -lh --color=auto' la='ls -lah --color=auto'
	alias update='zurbax update' install='sudo zpkg install' doctor='zurbax doctor'
	alias exe='zbridge run'
	[ -f /usr/share/bash-completion/bash_completion ] && . /usr/share/bash-completion/bash_completion
fi
