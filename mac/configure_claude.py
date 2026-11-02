"""Enter the official API key locally; never send it through the web workspace."""
import getpass
import json
import os
import tempfile
import urllib.error
import urllib.request
from claude_provider import CREDENTIALS


def main():
    print('Claude 官方 API 配置：密钥仅保存在这台 Mac，输入时不显示字符。')
    key = getpass.getpass('请粘贴 Anthropic API Key，然后按回车：').strip()
    if not key or any(char.isspace() for char in key):
        raise SystemExit('密钥为空或含空白字符，未修改配置。')
    request = urllib.request.Request('https://api.anthropic.com/v1/models?limit=1',
        headers={'x-api-key': key, 'anthropic-version': '2023-06-01'})
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            json.load(response)
    except urllib.error.HTTPError as error:
        raise SystemExit(f'官方 API 校验失败（HTTP {error.code}），未保存密钥。请检查密钥与账号权限。') from None
    except (OSError, ValueError):
        raise SystemExit('暂时无法连接官方 API，未保存密钥。请检查 Mac 网络后重试。') from None
    CREDENTIALS.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, temporary = tempfile.mkstemp(dir=CREDENTIALS.parent)
    try:
        with os.fdopen(fd, 'w') as stream:
            json.dump({'api_key': key}, stream)
        os.replace(temporary, CREDENTIALS)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print('密钥已通过 Models API 校验并安全保存。此校验不生成模型回复。')
    print('回到网页，刷新后选择 Claude。首次使用请先发一句“你好”验证额度。')
    print('模型回复与工具任务按官方 API 计费；每次任务默认预算上限为 1 美元。')


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print('\n已取消。')
