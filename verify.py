from __future__ import annotations

import asyncio
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

DEFAULT_URL = "http://127.0.0.1:8137/mcp"


async def verify(url: str) -> None:
    async with (
        httpx.AsyncClient(
            trust_env=False,
            headers={"User-Agent": "agentrepo-loteria-verify/1.0"},
        ) as client,
        streamable_http_client(url, http_client=client) as (read_stream, write_stream, _),
    ):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            tools = [t.name for t in (await session.list_tools()).tools]
            print("Tools:", tools)
            assert "validar_numero" in tools
            assert "validar_numeros" in tools

            single = await session.call_tool(
                "validar_numero",
                {
                    "numero": "03842",
                    "importe_jugado": "2.40",
                    "importe_pagado": "3",
                },
            )
            assert not single.isError
            print("validar_numero:", single.structuredContent)

            batch = await session.call_tool(
                "validar_numeros",
                {
                    "participaciones": [
                        {"number": "11076", "played": "2.40", "paid": "3.00"},
                        {"number": "00001", "played": "20.00", "paid": "20.00"},
                    ]
                },
            )
            assert not batch.isError
            print("validar_numeros:", batch.structuredContent)


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_URL
    asyncio.run(verify(target))
