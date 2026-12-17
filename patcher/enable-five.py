"""Enable this offline, dependency-free bundle using Hermes' atomic config API."""
from pathlib import Path
import sys

from hermes_cli.config_store import ConfigStore
from hermes_constants import get_hermes_home

home = Path(sys.argv[1]).resolve()
if get_hermes_home().resolve() != home:
    raise SystemExit('Refusing to write a different Hermes profile.')
names = {'account-switch', 'cloud-quota', 'ponytail'}
if any(not (home / 'plugins' / name / 'plugin.yaml').is_file() for name in names):
    raise SystemExit('An expected local plugin is missing.')
store = ConfigStore.for_path(home / 'config.yaml')
version = store.cas_version()
config = store.read(layer='raw', on_error='raise', readonly=True, backup=False)
plugins = config.get('plugins') or {}
if not isinstance(plugins, dict):
    raise SystemExit('The existing plugins section is not a mapping.')

def list_at(key):
    value = plugins.get(key)
    if value is None:
        return []
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise SystemExit(f'plugins.{key} must be a list of names.')
    return value

enabled = list_at('enabled')
disabled = list_at('disabled')
new_enabled = [name for name in enabled if name != 'chatgpt-accounts']
new_enabled.extend(sorted(names - set(new_enabled)))
new_disabled = [name for name in disabled if name not in names]
if 'chatgpt-accounts' in enabled and 'chatgpt-accounts' not in new_disabled:
    new_disabled.append('chatgpt-accounts')
changes = {f'plugins.{name}': new for name, old, new in (
    ('enabled', enabled, new_enabled), ('disabled', disabled, new_disabled)
) if old != new}
if changes:
    store.patch_keys(set_keys=changes, expected_version=version)
saved = store.read(layer='raw', on_error='raise', readonly=True, backup=False)['plugins']
if not names.issubset(saved.get('enabled', [])) or names.intersection(saved.get('disabled', [])) or 'chatgpt-accounts' in saved.get('enabled', []):
    raise SystemExit('Could not verify the stored plugin selection.')
print('Verified plugin selection: account-switch, cloud-quota, ponytail.')
