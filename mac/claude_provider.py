"""Official Anthropic credentials and Claude Code's structured event adapter."""
import json
import os
import shutil
from pathlib import Path

CREDENTIALS = Path.home() / '.config' / 'agent-control-plane' / 'anthropic.json'
MODELS = [
    {'id': 'sonnet', 'name': 'Claude Sonnet', 'description': 'Everyday coding', 'efforts': []},
    {'id': 'haiku', 'name': 'Claude Haiku', 'description': 'Lightweight tasks', 'efforts': []},
    {'id': 'opus', 'name': 'Claude Opus', 'description': 'Complex tasks', 'efforts': []},
]


def api_key():
    try:
        value = json.loads(CREDENTIALS.read_text()).get('api_key', '')
        return value.strip() if isinstance(value, str) else ''
    except (OSError, ValueError, AttributeError):
        return ''


def capabilities(binary):
    installed = bool(shutil.which(binary))
    configured = bool(api_key())
    return {'available': installed and configured, 'installed': installed,
            'configured': configured, 'default_model': 'sonnet', 'models': MODELS,
            'setup_message': 'Ready to test with your API account.' if installed and configured else
                'Add your Anthropic API key on your Mac.' if installed else 'Install Claude Code on your Mac.'}


def environment():
    key = api_key()
    if not key:
        raise ValueError('Claude API key is missing. Run Configure Claude.command on your Mac.')
    env = os.environ.copy()
    for name in list(env):
        if name.startswith(('ANTHROPIC_', 'CLAUDE_CODE_USE_', 'CLAUDE_CODE_OAUTH')):
            env.pop(name, None)
    env.update(ANTHROPIC_API_KEY=key, ANTHROPIC_BASE_URL='https://api.anthropic.com',
               CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
    return env


def command(binary, general=False, model='', effort='', images=None):
    if images:
        raise ValueError('Claude image uploads are not connected yet. Use Codex for images.')
    if model and model not in {m['id'] for m in MODELS}:
        raise ValueError('Choose a Claude model from the model menu.')
    if effort:
        raise ValueError('Use default reasoning for Claude.')
    result = [binary, '--bare', '--restricted', '--strict-mcp-config', '-p', '--output-format', 'stream-json', '--verbose',
              '--include-partial-messages', '--model', model or 'sonnet',
              '--max-budget-usd', os.environ.get('CLAUDE_MAX_BUDGET_USD', '1'), '--max-turns', '20']
    if general:
        result += ['--tools', '']
    else:
        # File operations are available; commands requiring approval are reported
        # rather than silently bypassing Claude Code's permission system.
        result += ['--tools', 'Read,Glob,Grep,Edit,Write,Bash',
                   '--allowedTools', 'Read,Glob,Grep,Edit,Write', '--permission-mode', 'acceptEdits']
    return result


class Stream:
    """Convert documented stream-json events to the workspace's shared UI format."""
    def __init__(self):
        self.message_id = ''
        self.blocks = {}
        self.tools = {}
        self.failed = False
        self.finished = False
        self.session_id = None
        self.last_text = None

    def feed(self, line):
        try:
            event = json.loads(line)
        except ValueError:
            return [{'type': 'error', 'message': line.strip()}] if line.strip() else []
        if not isinstance(event, dict):
            return []
        out = []
        kind = event.get('type')
        if event.get('session_id') and event['session_id'] != self.session_id:
            self.session_id = event['session_id']
            out.append({'type': 'thread.started', 'thread_id': self.session_id})
        def item(value):
            if value['type'] == 'agent_message':
                self.last_text = value['text']
            out.append({'type': 'item.updated', 'item': value.copy()})
        if kind == 'stream_event':
            detail = event.get('event', {})
            if detail.get('type') == 'message_start':
                self.message_id = detail.get('message', {}).get('id', 'message')
                self.blocks = {}
            index = detail.get('index', 0)
            if detail.get('type') == 'content_block_start':
                self.blocks[index] = detail.get('content_block', {}).copy()
            if detail.get('type') == 'content_block_delta':
                delta = detail.get('delta', {})
                if delta.get('type') == 'text_delta':
                    block = self.blocks.setdefault(index, {'type': 'text', 'text': ''})
                    block['text'] = block.get('text', '') + delta.get('text', '')
                    item({'id': f'{self.message_id}:{index}', 'type': 'agent_message', 'text': block['text']})
        elif kind == 'assistant':
            message = event.get('message', {})
            for index, block in enumerate(message.get('content', [])):
                if block.get('type') == 'text':
                    item({'id': f"{message.get('id', self.message_id)}:{index}", 'type': 'agent_message', 'text': block.get('text', '')})
                elif block.get('type') == 'tool_use':
                    tool = {'id': block['id'], 'type': 'tool_call', 'tool': block.get('name', 'Tool'),
                            'arguments': block.get('input', {}), 'status': 'in_progress'}
                    self.tools[tool['id']] = tool
                    item(tool)
        elif kind == 'user':
            for block in event.get('message', {}).get('content', []):
                if isinstance(block, dict) and block.get('type') == 'tool_result':
                    tool = self.tools.get(block.get('tool_use_id'), {'id': block.get('tool_use_id'), 'type': 'tool_call', 'tool': 'Tool'})
                    tool.update(status='failed' if block.get('is_error') else 'completed', result=block.get('content', ''))
                    item(tool)
        elif kind == 'result':
            self.finished = True
            self.failed = self.failed or bool(event.get('is_error')) or event.get('subtype') != 'success'
            if event.get('permission_denials'):
                self.failed = True
                out.append({'type': 'error', 'message': 'Some tool calls need approval on your Mac. They were not executed.'})
            if self.failed:
                out.append({'type': 'error', 'message': '\n'.join(event.get('errors') or []) or event.get('result') or f"Claude stopped: {event.get('subtype', 'error')}"})
            elif event.get('result') and event['result'] != self.last_text:
                item({'id': 'claude-final', 'type': 'agent_message', 'text': event['result']})
        elif kind == 'error':
            self.failed = True
            out.append({'type': 'error', 'message': event.get('message') or 'Claude API request failed.'})
        return out
