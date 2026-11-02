#!/bin/zsh
cd "${0:A:h}/mac" || exit 1
python_path="$HOME/.local/share/uv/python/cpython-3.12.13-macos-aarch64-none/bin/python3"
if [[ ! -x "$python_path" ]]; then
  python_path="$(command -v python3)"
fi
"$python_path" configure_claude.py
printf '\n按回车关闭窗口。'
read -r reply
