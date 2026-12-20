#!/bin/zsh
cd "${0:A:h}/mac" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
python_path="$(command -v python3.12 || command -v python3)"
if [[ -n "$python_path" ]]; then
  "$python_path" configure_claude.py
else
  printf '请安装 Python 3.11 或更高版本。\n'
fi
printf '\n按回车关闭窗口。'
read -r reply
