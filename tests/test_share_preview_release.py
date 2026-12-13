import importlib.util
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('share_release', ROOT / 'workers/share-preview-pilot/release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ShareReleaseTests(unittest.TestCase):
    def test_cloudflare_preflight_refuses_missing_and_split_traffic(self):
        cf = release.Cloudflare('a' * 32, 'FAKE_TOKEN')
        v1 = '11111111-1111-1111-1111-111111111111'
        d1 = '22222222-2222-2222-2222-222222222222'
        version = {'percentage': 100, 'version_id': v1}
        live = {'id': d1, 'versions': [version]}
        with patch.object(cf, 'request', return_value={'deployments': [live]}):
            self.assertEqual(cf.current(), (d1, v1))
        for deployments in ([], [{**live, 'versions': [version, version]}]):
            with patch.object(cf, 'request', return_value={'deployments': deployments}):
                with self.assertRaises(RuntimeError):
                    cf.current()

    def test_release_and_rollback_respect_live_deployment_ownership(self):
        previous = ('d-old', 'v-old')
        candidate = ('d-new', 'v-new')
        external = ('d-external', 'v-external')
        same_version_other_deployment = ('d-manual', 'v-new')
        for start, verified, get_after, writes in (
            (previous, True, candidate, ['v-new']),
            (previous, False, candidate, ['v-new', 'v-old']),
            (previous, False, external, ['v-new']),
            (previous, False, same_version_other_deployment, ['v-new']),
            (external, True, external, []),
        ):
            with self.subTest(start=start, verified=verified, get_after=get_after):
                cf = Mock()
                cf.current.side_effect = [start, candidate, get_after, ('d-restored', 'v-old')]
                cf.deploy.side_effect = ['d-new', 'd-restored']
                verify = Mock(side_effect=None if verified else ValueError('public probe failed'))
                if start == previous and verified:
                    release.activate(cf, previous, 'v-new', verify, 'rev')
                else:
                    with self.assertRaises((RuntimeError, ValueError)):
                        release.activate(cf, previous, 'v-new', verify, 'rev')
                self.assertEqual([call.args[0] for call in cf.deploy.call_args_list], writes)

    def test_wrong_branch_and_disabled_activation_fail_before_cloudflare(self):
        env = {'GITHUB_REPOSITORY': release.REPOSITORY, 'GITHUB_SHA': '1' * 40,
               'GITHUB_REF': 'refs/heads/master'}
        with patch.dict(release.os.environ, env, clear=True), patch.object(release, 'Cloudflare') as cf:
            with self.assertRaisesRegex(RuntimeError, 'not enabled'):
                release.run(True, ROOT)
            with patch.dict(release.os.environ, {'GITHUB_REF': 'refs/heads/topic'}):
                with self.assertRaisesRegex(RuntimeError, 'limited to'):
                    release.run(False, ROOT)
            cf.assert_not_called()

    def test_public_catalog_mismatch_stops_before_upload(self):
        env = {'GITHUB_REPOSITORY': release.REPOSITORY, 'GITHUB_SHA': '1' * 40,
               'GITHUB_REF': 'refs/heads/master', 'SHARE_PREVIEW_RELEASE_ON_WORKERS_FREE': '2' * 40}
        with patch.dict(release.os.environ, env, clear=True), patch.object(release, 'Cloudflare'), \
             patch.object(release, 'public_fetch', return_value=b'wrong catalog'), \
             patch.object(release.time, 'sleep'), patch.object(release.subprocess, 'check_output', side_effect=['2' * 40, '1' * 40]), \
             patch.object(release, 'upload') as upload:
            with self.assertRaisesRegex(RuntimeError, 'Pages is not serving'):
                release.run(True, ROOT)
            upload.assert_not_called()
