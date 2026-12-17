"""Read-only subscription quota for the authenticated Desktop session's cloud route."""
import hashlib
from collections import OrderedDict
from datetime import datetime, timezone
from threading import Lock
from time import monotonic

import httpx

_GROK_URL = 'https://cli-chat-proxy.grok.com/v1/billing?format=credits'
_CODEX_URL = 'https://chatgpt.com/backend-api/wham/usage'
_PROVIDERS = {'xai-oauth', 'openai-codex'}
_cache = OrderedDict()
_lock = Lock()


def as_date(value):
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value)
        except ValueError:
            return None
    else:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def window(kind, used, reset):
    if isinstance(used, bool) or not isinstance(used, (int, float)) or not 0 <= used <= 100:
        return None
    dt = as_date(reset)
    if dt is not None and dt <= datetime.now(timezone.utc):
        return None
    return {'kind': kind, 'remaining': round(100 - used, 3), 'resetAt': dt.isoformat() if dt else None}


def grok_windows(payload):
    config = payload.get('config') or {}
    period = config.get('currentPeriod') or {}
    kind = str(period.get('type') or '').lower().removeprefix('usage_period_type_')
    kind = kind if kind in {'daily', 'weekly', 'monthly'} else 'period'
    row = window(kind, config.get('creditUsagePercent'), period.get('end'))
    return [row] if row is not None else []


def codex_windows(windows):
    out = []
    for entry in windows:
        kind = {'Session': 'session', 'Weekly': 'weekly'}.get(entry.label)
        if kind and entry.scope == 'account':
            row = window(kind, entry.used_percent, entry.reset_at)
            if row is not None:
                out.append(row)
    return out


def load_windows(provider, token):
    if provider == 'xai-oauth':
        response = httpx.get(_GROK_URL, headers={'Authorization': f'Bearer {token}',
            'Accept': 'application/json', 'x-xai-token-auth': 'xai-grok-cli',
            'x-grok-client-mode': 'cli'}, timeout=5.0, follow_redirects=False)
        response.raise_for_status()
        return grok_windows(response.json())
    from agent.account_usage import _codex_headers, _codex_window_labels, _usage_windows
    response = httpx.get(_CODEX_URL, headers=_codex_headers(token, None), timeout=5.0, follow_redirects=False)
    response.raise_for_status()
    rate_limit = response.json().get('rate_limit') or {}
    return codex_windows(_usage_windows(rate_limit, _codex_window_labels(rate_limit), 'used_percent', 'reset_at'))


def _selected_token(provider):
    # The account rail choice is the quota source of truth, not the session's frozen route.
    try:
        import json
        from hermes_cli.auth import _auth_file_path, oauth_selected
        from hermes_cli.auth_store_read import read_store_text
        store = json.loads(read_store_text(_auth_file_path()))
        selected = oauth_selected(provider)
        rows = store.get('credential_pool', {}).get(provider, [])
        row = next((r for r in rows if isinstance(r, dict) and r.get('id') == selected), None)
        token = (row or {}).get('access_token')
        return token if isinstance(token, str) and token else None
    except Exception:
        return None


def for_route(route):
    provider = route.get('provider')
    if provider not in _PROVIDERS:
        return None
    token = _selected_token(provider) or route.get('api_key')
    result = {'provider': provider, 'windows': []}
    if not isinstance(token, str) or not token:
        return result
    key = (provider, hashlib.sha256(token.encode()).digest())
    with _lock:
        cached = _cache.get(key)
        if cached and monotonic() < cached[0]:
            return cached[1]
    try:
        result['windows'] = load_windows(provider, token)
    except (httpx.HTTPError, AttributeError, KeyError, TypeError, ValueError, OverflowError, RuntimeError):
        # Never pass a vendor response, auth header, or provider exception to the renderer/logs.
        result['error'] = True
    # Expire the cache at the first reset, or after a minute; retry empty reads sooner.
    now = datetime.now(timezone.utc)
    resets = [as_date(row['resetAt']) for row in result['windows'] if row['resetAt']]
    ttl = min(60.0, *[max(0.0, (dt - now).total_seconds()) for dt in resets]) if resets else (60 if result['windows'] else 20)
    with _lock:
        _cache[key] = (monotonic() + ttl, result)
        _cache.move_to_end(key)
        while len(_cache) > 32:
            _cache.popitem(last=False)
    return result


def read_quota(params, *, session_id):
    # The gateway authorizes the phase before invoking the handler. No account-wide lookup
    # for requests without a concrete session, and no credentials supplied by the renderer.
    if not session_id or set(params) - {'session_id', 'profile'}:
        return None
    from gateway.run_api import _ACTIVE_RUNNER
    from gateway.session_authorities import active_authority
    from gateway.session_contract import SessionRef
    from gateway.session_llm_oneshot import _session_runtime
    from hermes_cli.auth import AuthError
    authority = active_authority(_ACTIVE_RUNNER) if _ACTIVE_RUNNER else None
    if authority is None or session_id not in authority.sessions:
        return None
    try:
        route = _session_runtime(authority, SessionRef(authority.profile_id, session_id))() or {}
    except (AuthError, KeyError):
        return None
    return for_route(route)


def register(ctx):
    ctx.register_rpc('read', read_quota)
