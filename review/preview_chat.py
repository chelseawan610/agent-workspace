"""Local-only rendering fixture. No model calls or project changes."""
import json
import os
import sys
import tempfile
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mac'))
temporary = tempfile.TemporaryDirectory(prefix='chat-preview-')
os.environ['CONTROL_DB'] = str(Path(temporary.name) / 'jobs.db')
os.environ['CONTROL_TOKEN'] = 'preview-only'
import app

app.db_init()
answer = '''## 检查完成

**数据读取正常**，下面是用于验证排版的示例，不是实际项目结论。

| 检查项 | 结果 |
| --- | --- |
| 总行数 | 12 |
| 缺失值 | 2 |

> 相关性不等于因果关系。这里的引用应有浅灰底色。

1. 先检查数据
   - 保留原始文件
   - 记录缺失值
2. 再执行分析

```python
def summarize(values):
    return sum(values) / len(values)
```

可以使用 `summarize()` 计算均值。**代码块可复制**，长代码和表格可以横向滚动。
'''
def event(item, kind='item.completed'):
    return json.dumps({'type':kind,'item':item},ensure_ascii=False)+'\n'
progress = event({'id':'note','type':'agent_message','text':'我先检查数据结构，再核对缺失值。过程和最终答案会显示在同一条回复中。'})
tool = {'id':'tool','type':'command_execution','command':'python check_dataset.py','aggregated_output':'rows=12\nmissing=2','exit_code':0,'status':'completed'}
progress += event(tool)
turn={'id':'preview-turn','provider':'codex','model':'Preview model','prompt':'界面验收示例：展示检查过程、表格、引用和 Python 代码。','output':progress,'state':'running','started_at':app.timestamp(),'last_output_at':app.timestamp()}
app.JOBS['preview']={'id':'preview','title':'UI preview · sample data','workspace':'general','provider':'codex','model':'Preview model','state':'running','turns':[turn],'created_at':app.timestamp()}
def finish():
    turn.update(state='succeeded',finished_at=app.timestamp(),output=progress+event({'id':'final','type':'agent_message','text':answer}))
    app.JOBS['preview']['state']='succeeded'
threading.Timer(60,finish).start()
print('Local preview on http://127.0.0.1:8011 · token: preview-only',flush=True)
app.ThreadingHTTPServer(('127.0.0.1',8011),app.Handler).serve_forever()
