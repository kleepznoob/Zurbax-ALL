# Zurbax OS: shell defaults for developers (bash and zsh).
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac
export EDITOR=${EDITOR:-nvim} VISUAL=${VISUAL:-nvim}
[ -n "${BASH_VERSION:-}${ZSH_VERSION:-}" ] || return 0
command -v eza >/dev/null && { alias ls='eza --group-directories-first'; alias ll='eza -l --git --group-directories-first'; alias la='eza -la --git'; alias tree='eza --tree'; }
command -v bat >/dev/null && alias cat='bat --paging=never --style=plain'
command -v zoxide >/dev/null && eval "$(zoxide init "${ZSH_VERSION:+zsh}${BASH_VERSION:+bash}")"
alias g=git gs='git status -sb' gl='git log --oneline --graph -20' gd='git diff' lg='git log --graph --oneline --all'
alias ai='zurbax-agent'
if [ -n "${BASH_VERSION:-}" ]; then
	[ -f /usr/share/fzf/shell/key-bindings.bash ] && . /usr/share/fzf/shell/key-bindings.bash
	__zx_git() { b=$(git symbolic-ref --short HEAD 2>/dev/null || git rev-parse --short HEAD 2>/dev/null) && printf ' \001\033[2m\002%s\001\033[0m\002' "$b"; }
	PS1='\[\033[1;31m\]❯\[\033[0m\] \[\033[1m\]\w\[\033[0m\]$(__zx_git) '
fi
