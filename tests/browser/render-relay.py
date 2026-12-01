"""Render the deployment template with dummy values for an offline startup check."""
from pathlib import Path
from jinja2 import Environment, StrictUndefined

template = Path('/ansible/roles/turn/templates/turnserver.conf.j2').read_text()
rendered = Environment(undefined=StrictUndefined).from_string(template).render(
    private_ip='127.0.0.1', public_ip='127.0.0.1',
    turn_secret={'stdout': 'offline-config-check-secret-not-for-production'},
)
Path('/tests/generated-turn.conf').write_text(rendered)
