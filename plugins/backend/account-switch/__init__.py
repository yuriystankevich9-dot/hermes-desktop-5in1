"""Profile-local Desktop OAuth account selection over the gateway plugin RPC."""

from hashlib import sha256
import json
import os
import re

from agent.credential_pool import PooledCredential, SUPPORTED_POOL_STRATEGIES, _normalize_pool_priorities
from hermes_cli.auth import AUTH_STORE_VERSION, OAUTH_ACCOUNT_SELECTIONS, _auth_file_path, _auth_store_lock, _save_auth_store
from hermes_cli.auth_store_read import read_store_text
from hermes_cli.config import get_config_path
from hermes_cli.config_store import ConfigStore


_PROVIDER_ID = re.compile(r'[a-z0-9][a-z0-9._:-]{0,63}')
_LABELS = {'openai-codex': 'ChatGPT / Codex', 'xai-oauth': 'Grok', 'anthropic': 'Claude'}


def _unique_object(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise ValueError('Duplicate auth store key')
    return value


def _store(path):
    # The native loader can migrate data or back up invalid JSON; a status read must never write.
    try:
        store = json.loads(read_store_text(path), object_pairs_hook=_unique_object)
    except FileNotFoundError:
        return {}
    if not isinstance(store, dict) or not isinstance(store.get('credential_pool', {}), dict):
        raise ValueError('Invalid credential pool store')
    if not isinstance(store.get(OAUTH_ACCOUNT_SELECTIONS, {}), dict):
        raise ValueError('Invalid OAuth account selections')
    return store


def _ordered(provider, rows):
    if not isinstance(rows, list) or not all(
        isinstance(row, dict) and isinstance(row.get('id'), str) and row['id'].strip()
        and type(row.get('priority')) is int for row in rows
    ) or len({row['id'] for row in rows}) != len(rows):
        return None
    if provider != 'anthropic':
        return sorted(rows, key=lambda row: row['priority'])
    # Claude reloads with manual rows ahead of seeded sources, even after a priority edit.
    entries = [PooledCredential(provider, row['id'], str(row.get('label') or ''), 'oauth', row['priority'],
                                str(row.get('source', 'manual') or ''), '') for row in rows]
    _normalize_pool_priorities(provider, entries)
    priorities = {entry.id: entry.priority for entry in entries}
    return sorted(rows, key=lambda row: priorities[row['id']])


def _account_id(path, provider, row):
    identity = json.dumps([os.path.normcase(str(path.resolve())), provider, row['id']])
    return sha256(identity.encode('ascii')).hexdigest()[:32]


def _state(row):
    status = row.get('last_status')
    if status == 'dead':
        return 'dead'
    if status == 'exhausted':
        return 'cooldown'
    if (status is None or status == 'ok') and isinstance(row.get('access_token'), str) and row['access_token'].strip():
        return 'ready'
    return 'unavailable'


def _view(path, store):
    config = ConfigStore.for_path(get_config_path()).read(on_error='raise', readonly=True, backup=False)
    strategies = config.get('credential_pool_strategies', {})
    selected_map = store.get(OAUTH_ACCOUNT_SELECTIONS, {})
    providers = []
    for provider, raw in sorted(store.get('credential_pool', {}).items()):
        if not _PROVIDER_ID.fullmatch(provider):
            continue
        rows = _ordered(provider, raw)
        if not rows:
            continue
        strategy = strategies.get(provider, 'fill_first') if isinstance(strategies, dict) else None
        strategy = strategy.strip().lower() if isinstance(strategy, str) else ''
        strategy = strategy if strategy in SUPPORTED_POOL_STRATEGIES else 'unknown'
        accounts = []
        for row in rows:
            if row.get('auth_type') == 'oauth':
                account = _account_id(path, provider, row)
                accounts.append({'id': account, 'label': f'Account {account[:8]}', 'state': _state(row)})
        if accounts:
            selected = selected_map.get(provider)
            preferred = next((a['id'] for a, row in zip(accounts, (r for r in rows if r.get('auth_type') == 'oauth'))
                              if row['id'] == selected), None)
            providers.append({'id': provider, 'label': _LABELS.get(provider, provider), 'strategy': strategy,
                              'preferred': preferred, 'accounts': accounts})
    return {'providers': providers}


def read(params, *, session_id=None):
    try:
        path = _auth_file_path()
        return _view(path, _store(path))
    except Exception:
        # Gateway otherwise sends the exception detail and logs the traceback.
        raise RuntimeError('Could not read the profile account pool.') from None


def _choice(path, store, params):
    result = _view(path, store)
    if (not isinstance(params, dict) or params.keys() - {'provider', 'account', 'session_id'}
            or not isinstance(params.get('provider'), str) or not isinstance(params.get('account'), str)):
        return {**result, 'error': 'Expected a provider and an account ID.'}, None
    provider, account_id = params['provider'], params['account']
    view = next((item for item in result['providers'] if item['id'] == provider), None)
    matches = [item for item in view['accounts'] if item['id'] == account_id] if view else []
    if len(matches) != 1:
        return {**result, 'error': 'Account unavailable or ambiguous; reopen the selector.'}, None

    if matches[0]['state'] != 'ready':
        return {**result, 'error': 'Account is not ready in the saved pool.'}, None
    if view['preferred'] == account_id:
        return result, None
    if store.get('version', AUTH_STORE_VERSION) != AUTH_STORE_VERSION:
        return {**result, 'error': 'Unsupported credential store version.'}, None
    rows = _ordered(provider, store['credential_pool'][provider])
    return result, next(row['id'] for row in rows
                        if row.get('auth_type') == 'oauth' and _account_id(path, provider, row) == account_id)


def choose(params, *, session_id=None):
    try:
        path = _auth_file_path()
        result, selected = _choice(path, _store(path), params)
        if selected is None:
            return result
        with _auth_store_lock(target_path=path):
            # Re-plan under the writer lock so a concurrent native login/refresh is never overwritten.
            store = _store(path)
            result, selected = _choice(path, store, params)
            if selected is None:
                return result
            provider = params['provider']
            store.setdefault(OAUTH_ACCOUNT_SELECTIONS, {})[provider] = selected
            _save_auth_store(store, target_path=path)
            saved = _store(path)
            result = _view(path, saved)
            if saved.get(OAUTH_ACCOUNT_SELECTIONS, {}).get(provider) == selected and any(
                item['id'] == provider and item['preferred'] == params['account'] for item in result['providers']
            ):
                return result
            return {**result, 'error': 'Could not verify the saved account preference.'}
    except Exception:
        try:
            result = read({})
        except RuntimeError:
            result = {'providers': []}
        return {**result, 'error': 'Could not save the account preference.'}


def register(ctx):
    ctx.register_rpc('read', read)
    ctx.register_rpc('choose', choose)
