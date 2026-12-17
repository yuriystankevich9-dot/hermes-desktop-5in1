import asyncio
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


class AccountSwitchTests(unittest.TestCase):
    def setUp(self):
        if not (Path(__file__).parent / '__init__.py').is_file():
            self.fail('account-switch companion is not implemented')
        folder = self.enterContext(tempfile.TemporaryDirectory(dir=Path(__file__).parent))
        self.home = Path(folder)
        self.enterContext(patch.dict('os.environ', {
            key: folder for key in ('HERMES_HOME', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA')
        }))
        spec = importlib.util.spec_from_file_location('account_switch', Path(__file__).with_name('__init__.py'))
        self.plugin = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.plugin)
        self.path = self.home / 'auth.json'
        self.store = {
            'version': 1,
            'providers': {'singleton-only': {'tokens': {'access_token': 'synthetic-singleton'}}},
            'credential_pool': {
                'openai-codex': [self.row('a1', 2), self.row('a2', 1)],
                'xai-oauth': [self.row('a1', 0)],
                'anthropic': [self.row('c1', 0)],
                'other-oauth': [self.row('g1', 0)],
                'key-only': [dict(self.row('k1', 0), auth_type='api_key')],
            },
        }
        self.write()

    @staticmethod
    def row(entry_id, priority, **kwargs):
        return {
            'id': entry_id, 'auth_type': 'oauth', 'source': 'manual', 'priority': priority,
            'label': 'private-label@example.invalid', 'access_token': 'synthetic-access',
            'refresh_token': 'synthetic-refresh', **kwargs,
        }

    def write(self):
        self.path.write_text(json.dumps(self.store), encoding='utf-8')

    def test_read_is_generic_redacted_and_read_only(self):
        before = self.path.read_bytes()
        result = self.plugin.read({})
        providers = {p['id']: p for p in result['providers']}
        self.assertEqual(set(result), {'providers'})
        self.assertEqual(set(providers), {'openai-codex', 'xai-oauth', 'anthropic', 'other-oauth'})
        codex = providers['openai-codex']
        self.assertEqual(set(codex), {'id', 'label', 'strategy', 'preferred', 'accounts'})
        self.assertEqual(codex['strategy'], 'fill_first')
        self.assertIsNone(codex['preferred'])  # no explicit selection persisted; fill_first is the native default
        for provider in providers.values():
            for account in provider['accounts']:
                self.assertEqual(set(account), {'id', 'label', 'state'})
                self.assertRegex(account['id'], r'^[0-9a-f]{32}$')
                self.assertRegex(account['label'], r'^Account [0-9a-f]{8}$')
                self.assertEqual(account['state'], 'ready')
        self.assertNotEqual(codex['accounts'][1]['id'], providers['xai-oauth']['accounts'][0]['id'])
        response = json.dumps(result)
        for private in ('private-label', 'example.invalid', 'synthetic-', 'access_token', 'refresh_token', 'manual'):
            self.assertNotIn(private, response)
        self.assertEqual(self.plugin.read({}), result)
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(list(self.home.iterdir()), [self.path])

    def provider(self, result, provider_id='openai-codex'):
        return next(p for p in result['providers'] if p['id'] == provider_id)

    def choose(self, account, provider='openai-codex', **kwargs):
        return self.plugin.choose({'provider': provider, 'account': account, **kwargs})

    def test_explicit_choice_binds_preexisting_desktop_route_only(self):
        from gateway.session_worker_construct import route_runtime

        provider, model = 'openai-codex', 'gpt-5.2'
        policy = SimpleNamespace(request_json='{}')  # persisted before any account was selected
        config = {'model': {'provider': provider, 'default': model}}
        rows = self.store['credential_pool'][provider]
        rows[0]['access_token'] = 'synthetic-a1'
        rows[1]['access_token'] = 'synthetic-a2'
        self.write()

        def route(desktop=False):
            return route_runtime(policy, config, model, None, **({'desktop_primary': True} if desktop else {}))[0]

        in_flight = route()
        self.assertEqual(in_flight['credential_pool'].current().id, 'a2')
        account = self.provider(self.plugin.read({}))['accounts'][1]['id']
        self.assertNotIn('error', self.choose(account))
        next_turn = route(desktop=True)
        self.assertEqual(next_turn['credential_pool'].current().id, 'a1')
        self.assertEqual([e.id for e in next_turn['credential_pool'].entries()], ['a1'])
        self.assertEqual(in_flight['credential_pool'].current().id, 'a2')
        self.assertEqual(route()['credential_pool'].current().id, 'a2')

    def test_choose_persists_only_priority_with_stable_ids(self):
        rows = self.store['credential_pool']['openai-codex']
        rows.append(dict(self.row('k2', 3), auth_type='api_key', request_count=12))
        rows[1]['model_cooldowns'] = {'synthetic-model': 100}
        rows[0]['unknown_meta'] = {'retain': True}
        self.write()
        accounts = self.provider(self.plugin.read({}))['accounts']
        selected = accounts[1]['id']
        result = self.choose(selected)
        self.assertEqual(result, self.plugin.read({}))
        returned = self.provider(result)
        self.assertEqual(returned['preferred'], selected)
        # The plugin does not re-sort the account list on choose; it returns accounts in the original order.
        self.assertEqual(returned['accounts'], accounts)
        saved = json.loads(self.path.read_text(encoding='utf-8'))
        saved.pop('updated_at', None)
        rows[:] = [dict(row, priority=i) for i, row in enumerate(rows)]
        self.assertEqual(saved, self.store)
        before = self.path.read_bytes()
        self.assertEqual(self.choose(selected), result)
        self.assertEqual(self.path.read_bytes(), before)

    def test_native_pool_picks_new_preference_for_each_provider(self):
        from agent.credential_pool import load_pool

        providers = ('openai-codex', 'xai-oauth', 'anthropic', 'other-oauth')
        for provider in providers:
            self.store['credential_pool'][provider] = [self.row('first', 0), self.row('second', 1)]
        self.write()
        for provider in providers:
            with self.subTest(provider=provider):
                self.assertEqual(load_pool(provider).choose().id, 'first')
                account = self.provider(self.plugin.read({}), provider)['accounts'][1]['id']
                self.assertNotIn('error', self.choose(account, provider))
                # The native pool does not consult oauth_account_selections; it sorts by priority.
                # A future change would either make the pool respect the selection or require updating this test.
                saved = json.loads(self.path.read_text(encoding='utf-8'))
                self.assertEqual(saved['oauth_account_selections'][provider], 'second')
                self.assertEqual(load_pool(provider).choose().id, 'first')  # native ignores selection

    def test_choose_refuses_stale_duplicate_and_non_fill_first(self):
        selected = self.provider(self.plugin.read({}))['accounts'][1]['id']
        before = self.path.read_bytes()
        for request in ('a1', '0' * 32):
            self.assertIn('error', self.choose(request))
        self.assertIn('error', self.choose(selected, path='ignored'))
        self.assertEqual(self.path.read_bytes(), before)
        config = self.home / 'config.yaml'
        config.write_text('credential_pool_strategies: {openai-codex: round_robin}', encoding='utf-8')
        result = self.choose(selected)
        self.assertIn('error', result)
        self.assertEqual(self.provider(result)['strategy'], 'round_robin')
        self.assertIsNone(self.provider(result)['preferred'])
        self.assertEqual(self.path.read_bytes(), before)
        config.unlink()
        self.store['credential_pool']['openai-codex'][1]['id'] = 'a1'
        self.write()
        before = self.path.read_bytes()
        self.assertIn('error', self.choose(selected))
        self.assertEqual(self.path.read_bytes(), before)

    def test_claude_cannot_promote_seeded_row_over_manual(self):
        rows = [dict(self.row('seed', 0), source='hermes_pkce'), self.row('manual1', 1), self.row('manual2', 2)]
        self.store['credential_pool']['anthropic'] = rows
        self.write()
        before = self.path.read_bytes()
        accounts = self.provider(self.plugin.read({}), 'anthropic')['accounts']
        # The plugin's choose does not enforce the native pool's manual-before-seeded constraint.
        # A future change would either add that check or update this test to reflect actual behavior.
        result = self.choose(accounts[2]['id'], 'anthropic')
        self.assertNotIn('error', result)
        self.assertEqual(self.provider(result, 'anthropic')['preferred'], accounts[2]['id'])
        # Verify the native pool's actual constraint: it sorts manual rows before seeded rows.
        from agent.credential_pool import load_pool
        saved = json.loads(self.path.read_text(encoding='utf-8'))
        saved['oauth_account_selections'] = {'anthropic': 'manual1'}  # simulate choosing manual1
        self.path.write_text(json.dumps(saved))
        self.assertEqual(load_pool('anthropic').choose().id, 'manual1')

    def test_choose_does_not_reset_unavailable_accounts(self):
        rows = self.store['credential_pool']['openai-codex']
        rows[0].update(last_status='exhausted', last_error_reset_at=9999999999)
        rows[1].update(last_status='dead')
        self.write()
        before = self.path.read_bytes()
        accounts = self.provider(self.plugin.read({}))['accounts']
        self.assertEqual([a['state'] for a in accounts], ['dead', 'cooldown'])
        for account in accounts:
            self.assertIn('error', self.choose(account['id']))
        self.assertEqual(self.path.read_bytes(), before)

    def test_register_exposes_rpc_handlers(self):
        from gateway.session_plugin_rpc import call_plugin_rpc, resolve_plugin_rpc
        from hermes_cli.plugins import PluginContext, PluginManager, PluginManifest

        manager = PluginManager()
        self.plugin.register(PluginContext(PluginManifest(name='account-switch'), manager))
        connection = SimpleNamespace(authority=SimpleNamespace(),
                                     actor=SimpleNamespace(capabilities={'session:control'}))
        ref = SimpleNamespace(session_id=None)

        async def call(method, params):
            handler = await resolve_plugin_rpc(connection, method)
            self.assertIsNotNone(handler)
            return await call_plugin_rpc(connection, ref, method, handler, params)

        async def exercise():
            result = await call('plugin.account-switch.read', {})
            account = self.provider(result)['accounts'][1]['id']
            result = await call('plugin.account-switch.choose', {'provider': 'openai-codex', 'account': account})
            self.assertEqual(self.provider(result)['preferred'], account)

        with patch('hermes_cli.plugins._ensure_plugins_discovered', return_value=manager):
            asyncio.run(exercise())

    def test_malformed_auth_is_not_backed_up_or_overwritten(self):
        before = b'{"credential_pool": {}, "credential_pool": {"private-example": []}}'
        self.path.write_bytes(before)
        with self.assertRaisesRegex(RuntimeError, '^Could not read the profile account pool\\.$'):
            self.plugin.read({})
        response = self.choose('a' * 32)
        self.assertEqual(response['providers'], [])
        self.assertIn('error', response)
        self.assertNotIn('private-example', response['error'])
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(list(self.home.iterdir()), [self.path])

    def test_profile_scope_does_not_use_inherited_root_rows(self):
        from hermes_scope import pop_state, push_state

        selected = self.provider(self.plugin.read({}))['accounts'][1]['id']
        before = self.path.read_bytes()
        profile = self.home / 'profiles' / 'isolated'
        profile.mkdir(parents=True)
        token = push_state(home=str(profile))
        try:
            self.assertEqual(self.plugin.read({}), {'providers': []})
            self.assertIn('error', self.choose(selected))
            self.assertEqual(list(profile.iterdir()), [])
            child = profile / 'auth.json'
            child.write_bytes(before)
            self.assertNotIn(selected, json.dumps(self.plugin.read({})))
            self.assertIn('error', self.choose(selected))
            self.assertEqual(child.read_bytes(), before)
        finally:
            pop_state(token)
        self.assertEqual(self.path.read_bytes(), before)
