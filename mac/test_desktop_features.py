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

    def test_mac_default_overrides_previous_model_when_resuming(self):
        with patch.object(features, 'configured_model', return_value={'model':'mac-model','model_reasoning_effort':'high'}):
            command, _ = app.execution_request('codex', self.root, [{'provider':'codex','session_id':'session-a'}], 'Next')
        self.assertIn('resume', command)
        self.assertEqual(command[command.index('--model')+1], 'mac-model')
        self.assertIn('model_reasoning_effort="high"', command)


if __name__=='__main__':unittest.main()
