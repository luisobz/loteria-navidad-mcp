from __future__ import annotations

import os

from server import mcp

guard = mcp.settings.transport_security
if not guard or not guard.enable_dns_rebinding_protection:
    raise RuntimeError("Revisa la protección del transporte MCP (DNS rebinding)")

extra_hosts = [
    h.strip()
    for h in os.environ.get("MCP_ALLOWED_HOSTS", "agentrepo.dev,www.agentrepo.dev").split(",")
    if h.strip()
]
extra_origins = [
    o.strip()
    for o in os.environ.get(
        "MCP_ALLOWED_ORIGINS",
        "https://agentrepo.dev,https://www.agentrepo.dev,https://muse.ai,https://claude.ai,https://chatgpt.com",
    ).split(",")
    if o.strip()
]

for host in extra_hosts:
    if host not in guard.allowed_hosts:
        guard.allowed_hosts.append(host)

for origin in extra_origins:
    if origin not in guard.allowed_origins:
        guard.allowed_origins.append(origin)

mcp.settings.stateless_http = True
mcp.settings.json_response = True
app = mcp.streamable_http_app()
