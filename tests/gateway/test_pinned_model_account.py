"""A model row's pooled login is the turn's explicit key, not the pool's first entry."""
from types import SimpleNamespace


def test_pinned_account_replaces_the_launch_key(monkeypatch):
    from gateway.session_worker_construct import route_runtime

    seen = {}

    def resolve(**kwargs):
        seen.update(kwargs)
        return {'provider': 'openai-codex'}

    monkeypatch.setattr('hermes_cli.runtime_provider.resolve_runtime_provider', resolve)
    monkeypatch.setattr('hermes_cli.runtime_provider_custom._resolve_named_custom_runtime', lambda **_kwargs: None)
    monkeypatch.setattr('hermes_cli.inventory.pool_key_for_identity', lambda provider, identity: 'tok-b' if (provider, identity) == ('openai-codex', 'codex:a:b') else '')

    config = {'model': {'provider': 'openai-codex', 'pinned_account': 'codex:a:b'}}
    route_runtime(SimpleNamespace(request_json='{}'), config, 'gpt', 'launch-key', fallback=False)
    assert seen['explicit_api_key'] == 'tok-b'


def test_a_missing_pin_keeps_the_launch_key(monkeypatch):
    from gateway.session_worker_construct import route_runtime

    seen = {}

    def resolve(**kwargs):
        seen.update(kwargs)
        return {'provider': 'openai-codex'}

    monkeypatch.setattr('hermes_cli.runtime_provider.resolve_runtime_provider', resolve)
    monkeypatch.setattr('hermes_cli.runtime_provider_custom._resolve_named_custom_runtime', lambda **_kwargs: None)

    route_runtime(SimpleNamespace(request_json='{}'), {'model': {'provider': 'openai-codex'}}, 'gpt', 'launch-key', fallback=False)
    assert seen['explicit_api_key'] == 'launch-key'
