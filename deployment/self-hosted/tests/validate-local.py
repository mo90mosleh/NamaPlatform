#!/usr/bin/env python3
"""Exercise the actual Compose gateway in two new disposable projects."""
import json
import os
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

package = Path(__file__).resolve().parents[1]
root = Path(tempfile.mkdtemp(prefix="nama-e2a-", dir=sys.argv[1] if len(sys.argv) > 1 else None))
organization = str(uuid.uuid4())
project = "nama-test-" + secrets.token_hex(4)
password = "Aa1-" + secrets.token_urlsafe(24)
email = "administrator@example.invalid"
account_path = "/functions/v1/nama-commercial-accounts"
print(f"Disposable fixture directory: {root}", flush=True)


class TestInstance:
    def __init__(self, name, http, https):
        self.path = root / name
        self.path.mkdir(mode=0o700)
        self.origin = f"https://localhost:{https}"
        self.env = {**os.environ, "NAMA_INSTANCE_DIR": str(self.path)}
        config = {
            "PROJECT": f"{project}-{name}", "DEPLOYMENT_ID": project, "ORG_ID": organization,
            "ORG_NAME": "Isolated deployment test", "MODE": "local", "BIND_IP": "127.0.0.1",
            "HTTP_PORT": http, "HTTPS_PORT": https, "DOMAIN": "localhost", "ORIGIN": self.origin,
        }
        lines = (package / ".env.example").read_text().splitlines()
        for index, line in enumerate(lines):
            key = line.partition("=")[0].removeprefix("NAMA_")
            if key in config:
                lines[index] = f"NAMA_{key}={config[key]}"
        (self.path / ".env").write_text("\n".join(lines) + "\n")
        (self.path / "profile.json").write_bytes((package / "profiles/eforu.json").read_bytes())
        self.ctl("generate-secrets")
        exports = self.run("python3", str(package / "configure.py"), str(self.path), "exports", capture=True)
        self.compose = (
            "bash", "-ec", exports + '\nexec docker compose --env-file /dev/null -f "$0" -p "$NAMA_PROJECT" "$@"',
            str(package / "compose.yaml"),
        )
        self.anon = json.loads((self.path / ".state/connection.json").read_text())["publishableKey"]
        self.token = None
        self.password = password

    def run(self, *args, data=None, capture=False):
        result = subprocess.run(args, text=True, input=data, check=True, env=self.env, stdout=subprocess.PIPE if capture else None)
        return result.stdout.strip() if capture else None

    def ctl(self, *args):
        self.run(str(package / "namactl"), *args)

    def pg(self, query):
        return self.run(*self.compose, "exec", "-T", "-u", "postgres", "db",
                        "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "nama",
                        data=query, capture=True)

    def api(self, path, body=None, code=200, auth=True):
        token = self.token if auth and self.token else self.anon
        req = Request(self.origin + path, data=None if body is None else json.dumps(body).encode(),
                      headers={"Authorization": "Bearer " + token, "apikey": self.anon,
                               "Content-Type": "application/json", "Origin": self.origin})
        context = ssl.create_default_context(cafile=self.path / ".state/local-root.crt")
        try:
            response = urlopen(req, context=context, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            if response.status != code:
                raise RuntimeError(f"{path}: expected HTTP {code}, got {response.status}")
            content = response.read()
            if "json" in response.headers.get("Content-Type", ""):
                return json.loads(content)
            return content

    def rpc(self, name, body=None, **options):
        return self.api("/rest/v1/rpc/nama_commercial_" + name, body, **options)

    def sign_in(self):
        self.token = self.api(account_path, {"action": "login", "identifier": email,
                                             "password": self.password}, auth=False)["access_token"]

    def change_password(self):
        new_password = "Aa1-" + secrets.token_urlsafe(24)
        self.api(account_path, {"action": "change-password", "current": self.password,
                                "password": new_password, "confirm": new_password})
        self.rpc("snapshot", code=403)
        self.password = new_password
        self.sign_in()

    def seed_admin(self):
        user = self.run(*self.compose, "exec", "-T", "account", "deno", "run", "--cached-only",
                        "--allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY", "--allow-net=gateway:8081",
                        "/app/create-admin.mjs", data=json.dumps({"email": email, "password": password}), capture=True)
        assert str(uuid.UUID(user)) == user
        self.pg(f"insert into public.portal_memberships(organization_id,user_id,role) values('{organization}','{user}','ADMIN');")


def verify_profile(instance):
    assert instance.rpc("public_modules", auth=False) == ["org_chart", "kpi"]
    assert instance.rpc("login_options", auth=False) == {"provider": True, "recovery": False}
    instance.rpc("snapshot", auth=False, code=401)
    instance.api("/auth/v1/signup", {"email": email, "password": password}, code=422, auth=False)
    instance.api("/auth/v1/recover", {"email": email}, code=404, auth=False)
    html = instance.api("/login", auth=False).decode()
    assert '"commercial":true' in html and instance.anon in html
    assert b"<html" in instance.api("/", auth=False).lower()
    print("Verified HTTPS, commercial artifact, allowed modules and public route guards.", flush=True)


def record(source, kpi, kind, value, revision, **options):
    source.rpc("record_kpi", {"p_kpi": kpi, "p_kind": kind, "p_start": "2026-01-01",
                              "p_end": "2026-01-31", "p_value": value, "p_expected": revision,
                              "p_direction": "HIGHER" if kind == "target" else None}, **options)



def test_ports():
    with socket.socket() as http, socket.socket() as https:
        for port in (http, https):
            port.bind(("127.0.0.1", 0))
        return http.getsockname()[1], https.getsockname()[1]


def main():
    source = TestInstance("source", *test_ports())
    source.ctl("preflight")
    source.ctl("build")
    source.ctl("start")
    verify_profile(source)
    assert source.pg("select count(*) from public.kpis;") == "0"
    source.seed_admin()
    source.sign_in()
    source.change_password()
    generation = source.pg("select generation from nama_commercial.deployment;")
    department = source.rpc("namasaz", {"p_action": "department-create", "p_values": {"name": "Fixture department"},
                                        "p_generation": generation})
    position = source.rpc("namasaz", {"p_action": "position-create",
                                      "p_values": {"title": "Fixture position", "org_unit_id": department},
                                      "p_generation": generation})
    kpi = source.rpc("save_kpi", {"p_profile": {"name": "Fixture KPI", "code": "TEST-1",
                                               "position_id": position, "readiness_status": "READY"}})


    record(source, kpi, "target", 10, 0)
    record(source, kpi, "target", 12, 1)
    record(source, kpi, "actual", 6, 0)
    record(source, kpi, "actual", 7, 1)
    record(source, kpi, "target", 99, 1, code=409)
    snapshot = json.dumps(source.rpc("snapshot"), sort_keys=True)
    assert "Fixture KPI" in snapshot and "Fixture position" in snapshot
    assert all(f'"value": {value}' in snapshot for value in (6, 7, 10, 12))
    ledger = "select count(*),min(applied_at),max(applied_at) from nama_migrations.applied;"
    before = source.pg(ledger)
    assert before.split("|")[0] == "13"
    source.ctl("restart")
    source.ctl("start")
    source.sign_in()
    assert source.pg(ledger) == before
    assert json.dumps(source.rpc("snapshot"), sort_keys=True) == snapshot
    print("Verified PostgreSQL persistence, target and actual revisions, stale write denial, and unchanged migration ledger.", flush=True)
    source.ctl("monitor")
    source.ctl("backup")
    backup, = (source.path / "backups").glob("backup-*")
    source.ctl("verify-backup", str(backup))

    restored = TestInstance("restored", *test_ports())
    restored.ctl("restore", str(backup))
    assert restored.pg(ledger) == before
    restored.ctl("build")
    restored.ctl("start")
    verify_profile(restored)
    restored.password = source.password
    restored.sign_in()
    assert json.dumps(restored.rpc("snapshot"), sort_keys=True) == snapshot
    print("Verified restored Auth sign-in and identical KPI snapshot in a separate project.", flush=True)
    restored.ctl("stop")
    source.ctl("stop")


if __name__ == "__main__":
    main()
