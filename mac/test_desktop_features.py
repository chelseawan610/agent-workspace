import base64
import json
import sqlite3
import struct
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest.mock import patch

import app
import desktop_features as features


def sample_png(reverse=False):
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))
    width, height = 160, 100
    # A deterministic red left / blue right image for integration verification.
    left, right = (b'\x28\x64\xdc', b'\xe8\x32\x32') if reverse else (b'\xe8\x32\x32', b'\x28\x64\xdc')
    rows = b''.join(b'\x00' + left * 80 + right * 80 for _ in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', width, height, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


class DesktopFeaturesTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.patches = [patch.object(app, 'DB_PATH', self.root/'jobs.db'), patch.object(app, 'JOBS', {}), patch.object(app, 'WORKSPACE_ROOTS', [self.root])]
        for item in self.patches:
            item.start()
        app.db_init()

    def tearDown(self):
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def test_browse_filters_files_and_hidden_folders_without_registering(self):
        (self.root/'Project A').mkdir()
        (self.root/'.private').mkdir()
        data=features.browse_folders(str(self.root))
        self.assertEqual([entry['name'] for entry in data['folders']], ['Project A'])
        self.assertEqual(data['parent'],str(self.root.parent))
        self.assertEqual(app.registered_workspaces(),[])

    def test_create_folder_at_selected_parent_and_reject_bad_names(self):
        result=features.create_folder(str(self.root),'New research')
        self.assertTrue(Path(result).is_dir())
        for name in ('../escape','/tmp/oops','','.hidden','a/b'):
            with self.assertRaises(ValueError):features.create_folder(str(self.root),name)
        with self.assertRaises(ValueError):features.create_folder(str(self.root),'New research')

    def test_project_file_preview_is_bounded_and_confined_to_project(self):
        project=self.root/'Project';project.mkdir()
        (project/'src').mkdir();(project/'src'/'agent.py').write_text('print("hello")\n',encoding='utf-8')
        (project/'notes.txt').write_text('notes',encoding='utf-8')
        (project/'image.png').write_bytes(b'\x89PNG')
        (project/'.env').write_text('SECRET=value',encoding='utf-8')
        (project/'node_modules').mkdir()
        (project/'node_modules'/'hidden.js').write_text('no',encoding='utf-8')
        listing=features.workspace_file_listing(project)
        self.assertEqual([(item['name'],item['kind']) for item in listing['items']], [('src','folder'),('image.png','file'),('notes.txt','file')])
        self.assertFalse(next(item for item in listing['items'] if item['name']=='image.png')['previewable'])
        code=features.read_workspace_text(project,'src/agent.py')
        self.assertEqual(code['content'],'print("hello")\n')
        with self.assertRaisesRegex(ValueError,'inside this project'):
            features.read_workspace_text(project,'../outside.py')
        with self.assertRaisesRegex(ValueError,'Hidden and generated'):
            features.read_workspace_text(project,'.env')
        outside=self.root/'outside.py';outside.write_text('private',encoding='utf-8')
        (project/'escape.py').symlink_to(outside)
        with self.assertRaises(ValueError):features.read_workspace_text(project,'escape.py')
        huge=project/'large.py';huge.write_bytes(b'x'*(features.MAX_PREVIEW_BYTES+1))
        with self.assertRaisesRegex(ValueError,'too large'):
            features.read_workspace_text(project,'large.py')

    def test_office_preview_extracts_text_and_hidden_mode_explains_omissions(self):
        project=self.root/'Project';project.mkdir();(project/'.cache').mkdir();(project/'.cache'/'generated.txt').write_text('generated',encoding='utf-8')
        (project/'.gitignore').write_text('*.tmp',encoding='utf-8')
        import zipfile
        with zipfile.ZipFile(project/'brief.docx','w') as archive:
            archive.writestr('word/document.xml','<document xmlns:w="w"><w:body><w:p><w:r><w:t>Quarterly brief</w:t></w:r></w:p></w:body></document>')
        result=features.read_workspace_document(project,'brief.docx')
        self.assertTrue(result['previewable']);self.assertIn('Quarterly brief',result['content']);self.assertEqual(result['format'],'docx')
        normal=features.workspace_file_listing(project)
        self.assertEqual([item['name'] for item in normal['items']],['.gitignore','brief.docx'])
        expanded=features.workspace_file_listing(project,include_hidden=True)
        self.assertIn('.cache', [item['name'] for item in expanded['items']])
        with self.assertRaisesRegex(ValueError,'Hidden and generated'):
            features.read_workspace_document(project,'.cache/generated.txt',include_hidden=True)

    def test_real_image_decode_persistence_and_path_validation(self):
        record=features.save_image(app.DB_PATH,{'name':'../../photo.png','data':base64.b64encode(sample_png()).decode()})
        saved,path=features.get_image(app.DB_PATH,record['id'])
        self.assertEqual(saved['name'],'photo.png')
        self.assertTrue(path.read_bytes().startswith(b'\x89PNG'))
        self.assertEqual(path.stat().st_mode & 0o777,0o600)
        self.assertFalse(list(path.parent.glob('*.upload')))
        with self.assertRaises(ValueError):features.get_image(app.DB_PATH,'../jobs.db')
        with self.assertRaises(ValueError):features.save_image(app.DB_PATH,{'data':base64.b64encode(b'not an image').decode()})
        with self.assertRaises(ValueError):features.save_image(app.DB_PATH,{'data':'!!!'})

    def test_model_effort_and_image_reach_new_and_resumed_commands(self):
        catalog={'default_model':'vision-model','models':[{'id':'vision-model','images':True,'efforts':['low','high'],'default_effort':'low'}]}
        with patch.object(features,'codex_models',return_value=catalog):
            for history in ([],[{'provider':'codex','session_id':'session-a'}]):
                command,prompt=app.execution_request('codex',self.root,history,'Describe',model='vision-model',effort='high',image_paths=[self.root/'image.png'])
                self.assertEqual(command[command.index('--model')+1],'vision-model')
                self.assertIn('model_reasoning_effort="high"',command)
                self.assertEqual(command[command.index('--image')+1],str(self.root/'image.png'))
                self.assertIn('danger-full-access',command)
                self.assertIn('approval_policy="never"',command)
                if history:self.assertIn('resume',command)
            with self.assertRaises(ValueError):features.model_options('codex','unknown','')
            with self.assertRaises(ValueError):features.model_options('codex','vision-model','ultra')
            catalog['models'][0]['images']=False
            with self.assertRaises(ValueError):features.model_options('codex','vision-model','',True)

    def test_missing_or_too_many_images_do_not_create_chat(self):
        for attachments in (['0'*32],['0'*32]*5,'not a list'):
            with self.assertRaises(ValueError):app.start_provider('codex','hello',str(self.root),attachment_ids=attachments)
        self.assertEqual(app.JOBS,{})

    def test_document_storage_keeps_bytes_and_cannot_be_used_as_image(self):
        data=b'customer,value\nChelsea,42\n'
        record=features.save_attachment(app.DB_PATH,{'kind':'file','name':'../../report.csv','data':base64.b64encode(data).decode()})
        saved,path=features.get_attachment(app.DB_PATH,record['id'])
        self.assertEqual(saved['kind'],'file')
        self.assertEqual(saved['name'],'report.csv')
        self.assertEqual(path.read_bytes(),data)
        self.assertEqual(path.parent,self.root/'attachments')
        self.assertEqual(path.stat().st_mode&0o777,0o600)
        with self.assertRaises(ValueError):features.get_image(app.DB_PATH,record['id'])
        for body in ({'kind':'file','name':'secret.exe','data':'YQ=='},
                     {'kind':'file','name':'report.csv','data':'!!!'},
                     {'kind':'file','name':'report.csv','data':base64.b64encode(b'x'*(features.MAX_IMAGE_BYTES+1)).decode()}):
            with self.assertRaises(ValueError):features.save_attachment(app.DB_PATH,body)

    def test_mixed_attachments_reach_live_run_as_files_and_native_images(self):
        from test_conversations import ImmediateThread
        from unittest.mock import MagicMock
        doc=features.save_attachment(app.DB_PATH,{'kind':'file','name':'notes.md','data':base64.b64encode(b'Test attachment content').decode()})
        photo=features.save_image(app.DB_PATH,{'name':'photo.png','data':base64.b64encode(sample_png()).decode()})
        live=MagicMock()
        with patch.object(app.threading,'Thread',ImmediateThread),patch.object(app,'LiveRun',return_value=live),patch.object(app,'model_options',return_value=[]):
            job_id=app.start_provider('codex','Read both','general',attachment_ids=[doc['id'],photo['id']])
        self.assertEqual(app.JOBS[job_id]['state'],'succeeded')
        args=live.run.call_args.args
        self.assertIn(str(self.root/'attachments'/(doc['id']+'.md')),args[0])
        self.assertEqual(args[3],[self.root/'attachments'/(photo['id']+'.png')])
        self.assertEqual(app.JOBS[job_id]['turns'][0]['prompt'],'Read both')
        self.assertEqual(app.JOBS[job_id]['turns'][0]['attachments'][0]['kind'],'file')

    def test_document_steer_reaches_running_agent(self):
        from unittest.mock import MagicMock
        doc=features.save_attachment(app.DB_PATH,{'kind':'file','name':'notes.txt','data':'aGVsbG8='})
        app.JOBS['chat']={'id':'chat','turns':[{'id':'turn','state':'running','provider':'codex'}]}
        run=MagicMock()
        with patch.dict(app.ACTIVE_RUNS,{'turn':run}):
            app.steer_provider('chat','turn','Use this file',[doc['id']])
        self.assertIn(doc['id']+'.txt',run.steer.call_args.args[0])
        self.assertEqual(run.steer.call_args.args[1],[])

    def test_mac_default_overrides_previous_model_when_resuming(self):
        with patch.object(features, 'configured_model', return_value={'model':'mac-model','model_reasoning_effort':'high'}):
            command, _ = app.execution_request('codex', self.root, [{'provider':'codex','session_id':'session-a'}], 'Next')
        self.assertIn('resume', command)
        self.assertEqual(command[command.index('--model')+1], 'mac-model')
        self.assertIn('model_reasoning_effort="high"', command)


if __name__=='__main__':unittest.main()
