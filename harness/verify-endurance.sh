#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Opt-in Socketless Chaos Proxy & bounded mini-soak endurance verifier (Rule Zero: 1 container, --network none).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
UPSTREAM_ABS="$(cd "${QA11X_UPSTREAM_DIR:-${LAB_ROOT}/../qa-testing-blueprints}" && pwd -P)"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"

if [ "${QA_MAX_CONCURRENT_CONTAINERS}" != "1" ]; then
  echo "ERROR: Rule Zero requires QA_MAX_CONCURRENT_CONTAINERS=1." >&2
  exit 2
fi

docker run --rm --restart=no --network none \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,nodev \
  --cpus=2.0 --memory=1g --pids-limit=128 \
  --cap-drop=ALL --security-opt=no-new-privileges:true \
  -u "${DOCKER_UID}:${DOCKER_GID}" \
  -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e PYTHONDONTWRITEBYTECODE=1 \
  -v "${UPSTREAM_ABS}/.agents/scripts:/scripts:ro" \
  "${QA_PYTHON_IMAGE}" \
  python3 -c '
import asyncio, os, random, resource, sys
sys.path.insert(0, "/scripts")
import socketless_chaos_proxy as scp

async def run_soak() -> None:
    async def echo(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        data = await reader.read(4096)
        writer.write(b"OK:" + data)
        await writer.drain()
        writer.close()

    upstream = await asyncio.start_server(echo, "127.0.0.1", 0)
    up_port = int(upstream.sockets[0].getsockname()[1])
    rng = random.Random(11)
    proxy = await asyncio.start_server(
        lambda r, w: scp._handle_client(r, w, "127.0.0.1", up_port, rng, 1, 1, 0.0),
        "127.0.0.1",
        0,
    )
    proxy_port = int(proxy.sockets[0].getsockname()[1])
    rss_start = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    fd_start = len(os.listdir("/proc/self/fd"))
    try:
        for i in range(40):
            r, w = await asyncio.open_connection("127.0.0.1", proxy_port)
            payload = f"soak-frame-{i}".encode()
            w.write(payload)
            await w.drain()
            w.write_eof()
            reply = await r.read(4096)
            w.close()
            await w.wait_closed()
            assert reply == b"OK:" + payload, f"Corrupted frame {i}: {reply!r}"
    finally:
        proxy.close()
        upstream.close()
        await proxy.wait_closed()
        await upstream.wait_closed()
    rss_end = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    fd_end = len(os.listdir("/proc/self/fd"))
    assert fd_end <= fd_start + 8, f"FD leak detected: start={fd_start}, end={fd_end}"
    assert rss_end <= max(rss_start * 2, rss_start + 32768), f"RSS spike: start={rss_start}, end={rss_end}"
    print(f"PASS  endurance  frames=40/40, fd_delta={fd_end - fd_start}, rss_kb={rss_start}->{rss_end}")

asyncio.run(run_soak())
'
