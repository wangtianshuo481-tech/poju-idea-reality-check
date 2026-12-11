import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from poju_runtime import load_selected_skills


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


class RegisteredMethodLoading(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.name='poju-test-registered-version'
        self.old='---\nname: '+self.name+'\ndescription: Original method.\n---\nOld method.\n'
        self.current=self.old.replace('Old method.','Reviewed current method.')
        self.standalone=self.root/'personal'/'SKILL.md'
        self.standalone.parent.mkdir()
        self.standalone.write_text(self.old)
        self.row={'name':self.name,'skill_sha256':digest(self.current),
                  'standalone_main_sha256':digest(self.old),'independent_copy':True,
                  'independent_body_matches_bundle':False}
        self.bundle=self.root/'modules.json'
        self.write_bundle()

    def write_bundle(self,instructions=None,include=True):
        data={self.name:{'instructions':self.current if instructions is None else instructions,
                         'resources':{}}} if include else {}
        self.bundle.write_text(json.dumps(data))

    def load(self,bundle=True):
        return load_selected_skills([self.row],self.root,[self.name],self.bundle if bundle else None)

    def test_explicit_divergence_selects_reviewed_bundle(self):
        self.assertTrue(self.load()[0]['instructions'].startswith(self.current))

    def test_tampered_standalone_is_rejected_even_with_valid_bundle(self):
        self.standalone.write_text(self.old+'Unreviewed change.\n')
        with self.assertRaisesRegex(ValueError,'Unreviewed standalone version'):
            self.load()

    def test_missing_standalone_digest_is_rejected(self):
        self.row.pop('standalone_main_sha256')
        with self.assertRaisesRegex(ValueError,'Unreviewed standalone version'):
            self.load()

    def test_tampered_bundle_is_rejected_even_with_valid_standalone(self):
        self.write_bundle(self.current+'Unreviewed change.\n')
        with self.assertRaisesRegex(ValueError,'Unreviewed bundled version'):
            self.load()

    def test_missing_bundle_body_is_rejected(self):
        self.bundle.write_text(json.dumps({self.name:{'resources':{}}}))
        with self.assertRaisesRegex(ValueError,'Unreviewed bundled version'):
            self.load()

    def test_missing_bundle_resource_index_is_rejected(self):
        self.bundle.write_text(json.dumps({self.name:{'instructions':self.current}}))
        with self.assertRaisesRegex(ValueError,'Invalid bundled resources'):
            self.load()

    def test_missing_bundle_is_clear_and_does_not_return_old_copy(self):
        with self.assertRaisesRegex(ValueError,'Reviewed bundled version required for current version'):
            self.load(bundle=False)

    def test_missing_bundle_entry_is_rejected(self):
        self.write_bundle(include=False)
        with self.assertRaisesRegex(ValueError,'Reviewed bundled version required for current version'):
            self.load()

    def test_registered_bundle_can_load_without_personal_copy(self):
        self.standalone.unlink()
        self.assertTrue(self.load()[0]['instructions'].startswith(self.current))

    def test_ambiguous_personal_identity_is_rejected_before_bundle(self):
        duplicate=self.root/'duplicate'/'SKILL.md'
        duplicate.parent.mkdir()
        duplicate.write_text(self.old)
        with self.assertRaisesRegex(ValueError,'Skill missing or ambiguous'):
            self.load()

    def test_nonboolean_divergence_does_not_enable_bundle_override(self):
        self.row['independent_body_matches_bundle']='false'
        with self.assertRaisesRegex(ValueError,'Unreviewed skill version'):
            self.load()

    def test_current_matching_personal_copy_still_loads_without_bundle(self):
        self.row['independent_body_matches_bundle']=True
        self.row['skill_sha256']=digest(self.old)
        self.assertEqual(self.load(bundle=False)[0]['instructions'],self.old)

    def test_unregistered_bundle_method_is_rejected(self):
        with self.assertRaises(PermissionError):
            load_selected_skills([],self.root,[self.name],self.bundle)

    def test_real_current_106_method_directory(self):
        controller=Path(__file__).resolve().parents[1]
        rows=json.loads((controller/'references/registry.json').read_text())
        bundle_path=controller/'references/modules.json'
        modules=json.loads(bundle_path.read_text())
        self.assertEqual(len(rows),106)
        for row in rows:
            with self.subTest(method=row['name']):
                loaded=load_selected_skills(rows,controller.parent,[row['name']],bundle_path)
                self.assertEqual(loaded[0]['name'],row['name'])
                self.assertTrue(loaded[0]['instructions'].startswith(modules[row['name']]['instructions']))


if __name__=='__main__':
    unittest.main()
