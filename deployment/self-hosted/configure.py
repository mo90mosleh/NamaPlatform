#!/usr/bin/env python3
"""Read literal instance configuration and prepare private Compose inputs."""
import base64
import fcntl
import getpass
import hmac
import json
import os
import re
import secrets
import shlex
import sys
import time
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlsplit

PACKAGE = Path(__file__).resolve().parent
instance = Path(sys.argv[1]).resolve()
command = sys.argv[2]
state = instance / ".state"
secret_path = state / "secrets.json"


def read_config(path):
    result = {}
    for number, line in enumerate(path.read_text().splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or not re.fullmatch(r"NAMA_[A-Z_]+", key) or key in result:
            raise ValueError(f"{path.name}:{number}: invalid or duplicate setting")
        result[key] = value.strip()
    return result


def write_private(path, value):
    descriptor, temporary = tempfile.mkstemp(prefix=".nama-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w") as stream:
            stream.write(value)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def jwt(key, role):
    def encode(data):
        return base64.urlsafe_b64encode(data).decode().rstrip("=")
    head = encode(b'{"alg":"HS256","typ":"JWT"}')
    claims = encode(json.dumps({"role": role, "iss": "supabase", "exp": int(time.time()) + 315360000}).encode())
    data = f"{head}.{claims}"
    return data + "." + encode(hmac.digest(key.encode(), data.encode(), "sha256"))


def generate(config):
    state.mkdir(mode=0o700, exist_ok=True)
    with (state / ".secrets.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if secret_path.exists():
            return
        identity = {key: config[key] for key in ("NAMA_PROJECT", "NAMA_DEPLOYMENT_ID", "NAMA_ORG_ID", "NAMA_DB_NAME")}
        values = {name: secrets.token_hex(32) for name in ("postgres", "auth", "rest", "jwt")}
        values.update(identity=identity, instance=str(uuid.uuid4()),
                      anon=jwt(values["jwt"], "anon"), service=jwt(values["jwt"], "service_role"))
        write_private(secret_path, json.dumps(values) + "\n")


def validate(config):
    def require(key, pattern):
        if not re.fullmatch(pattern, config[key]):
            raise ValueError(f"{key} is invalid")
    require("NAMA_PROJECT", r"[a-z][a-z0-9-]{2,45}")
    require("NAMA_DEPLOYMENT_ID", r"[a-z][a-z0-9_-]{1,63}")
    require("NAMA_DB_NAME", r"[a-z][a-z0-9_]{0,40}")
    require("NAMA_ORG_NAME", r"[^\x00-\x1f]{1,150}")
    if str(uuid.UUID(config["NAMA_ORG_ID"])) != config["NAMA_ORG_ID"]:
        raise ValueError("NAMA_ORG_ID must be a canonical UUID")
    for key in ("NAMA_FEEDBACK", "NAMA_RECOVERY", "NAMA_POWER_BI"):
        require(key, r"true|false")
    require("NAMA_MODE", r"public|local")
    require("NAMA_AUTH_JWT_TTL", r"[1-9][0-9]{2,3}")
    if not 300 <= int(config["NAMA_AUTH_JWT_TTL"]) <= 3600:
        raise ValueError("NAMA_AUTH_JWT_TTL must be 300 to 3600 seconds")
    import ipaddress
    if ipaddress.ip_address(config["NAMA_BIND_IP"]).version != 4:
        raise ValueError("Use an IPv4 listener in NAMA_BIND_IP")
    for key in ("NAMA_HTTP_PORT", "NAMA_HTTPS_PORT", "NAMA_BACKUP_KEEP", "NAMA_SMTP_PORT"):
        require(key, r"[1-9][0-9]{0,4}")
        if int(config[key]) > 65535:
            raise ValueError(f"{key} exceeds 65535")
    if config["NAMA_HTTP_PORT"] == config["NAMA_HTTPS_PORT"]:
        raise ValueError("HTTP and HTTPS ports must differ")
    url = urlsplit(config["NAMA_ORIGIN"])
    local = config["NAMA_MODE"] == "local"
    if local and (config["NAMA_BIND_IP"] != "127.0.0.1" or config["NAMA_DOMAIN"] != "localhost"):
        raise ValueError("Local mode requires localhost and loopback binding")
    if not local:
        require("NAMA_DOMAIN", r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
    expected_url = "https://" + config["NAMA_DOMAIN"]
    if config["NAMA_HTTPS_PORT"] != "443":
        expected_url += ":" + config["NAMA_HTTPS_PORT"]
    if url.scheme != "https" or config["NAMA_ORIGIN"] != expected_url:
        raise ValueError("NAMA_ORIGIN must be the exact HTTPS domain and published port, without a trailing slash")
    if config["NAMA_RECOVERY"] == "true" and (not config["NAMA_SMTP_HOST"] or not config["NAMA_SMTP_SENDER"]):
        raise ValueError("Recovery requires SMTP host and sender")
    for key in ("NAMA_SMTP_HOST", "NAMA_SMTP_USER", "NAMA_SMTP_SENDER"):
        if any(ord(char) < 32 for char in config[key]):
            raise ValueError(f"{key} contains a control character")


def render(config, values):
    current = {key: config[key] for key in values["identity"]}
    if current != values["identity"]:
        raise ValueError("Project, deployment, organization and database are immutable for this instance")
    db = config["NAMA_DB_NAME"]
    envs = {
        "db": {"POSTGRES_PASSWORD": values["postgres"], "NAMA_AUTH_DB_PASSWORD": values["auth"], "NAMA_API_DB_PASSWORD": values["rest"]},
        "auth": {
            "GOTRUE_DB_DATABASE_URL": f"postgres://supabase_auth_admin:{values['auth']}@db:5432/{db}",
            "GOTRUE_JWT_SECRET": values["jwt"],
        },
        "rest": {
            "PGRST_DB_URI": f"postgres://nama_api:{values['rest']}@db:5432/{db}",
            "PGRST_JWT_SECRET": values["jwt"],
        },
        "account": {"SUPABASE_ANON_KEY": values["anon"], "SUPABASE_SERVICE_ROLE_KEY": values["service"]},
    }
    if config["NAMA_SMTP_HOST"]:
        if config["NAMA_SMTP_USER"] and not values.get("smtp"):
            raise ValueError("Store the SMTP password with namactl smtp-password")
        for key, name in (("HOST","HOST"), ("PORT","PORT"), ("USER","USER"), ("ADMIN_EMAIL","SENDER")):
            envs["auth"]["GOTRUE_SMTP_"+key] = config["NAMA_SMTP_"+name]
        envs["auth"].update(GOTRUE_SMTP_PASS=values.get("smtp",""),
                            GOTRUE_MAILER_TEMPLATES_RECOVERY="http://gateway:8081/recovery.html")
    for name, env in envs.items():
        write_private(state / f"{name}.env", "".join(f"{key}={value}\n" for key, value in env.items()))

    profile = json.loads((instance / "profile.json").read_text())
    profile.update(deploymentId=config["NAMA_DEPLOYMENT_ID"], organizationId=config["NAMA_ORG_ID"])
    def toggle(field, key, enabled):
        profile[field] = sorted((set(profile[field]) - {key}) | ({key} if enabled else set()))
    toggle("enabledCapabilities","core.feedback",config["NAMA_FEEDBACK"]=="true")
    toggle("enabledCapabilities","kpi.power_bi",config["NAMA_POWER_BI"]=="true")
    toggle("enabledIntegrations","integration.power_bi",config["NAMA_POWER_BI"]=="true")
    write_private(state/"policy.json",json.dumps(profile)+"\n")
    connection = {"url":config["NAMA_ORIGIN"],"publishableKey":values["anon"],"demonstration":config["NAMA_FEEDBACK"]=="true"}
    write_private(state/"connection.json",json.dumps(connection)+"\n")
    (instance/"site").mkdir(mode=0o755,exist_ok=True)
    return {
        **config, "NAMA_INSTANCE": str(instance), "NAMA_STATE": str(state), "NAMA_INSTANCE_ID": values["instance"],
        "NAMA_TLS_FILE": "/etc/nama/tls/"+config["NAMA_MODE"]+".caddy",
        "NAMA_RECOVERY_FILE": "/etc/nama/tls/recovery-"+config["NAMA_RECOVERY"]+".caddy",
    }


try:
    expected = read_config(PACKAGE/".env.example")
    supplied = read_config(instance/".env")
    if unknown := set(supplied)-set(expected):
        raise ValueError("Unknown settings: "+", ".join(sorted(unknown)))
    config = expected | supplied
    validate(config)
    if command == "generate":
        generate(config)
    values = json.loads(secret_path.read_text())
    if command == "smtp-password":
        password = getpass.getpass("SMTP password: ")
        if not password or any(ord(char) < 32 for char in password):
            raise ValueError("SMTP password is empty or contains a control character")
        values["smtp"] = password
        write_private(secret_path, json.dumps(values)+"\n")
    elif command == "exports":
        for key, value in render(config, values).items():
            print(f"export {key}={shlex.quote(value)}")
except (OSError,ValueError,TypeError,KeyError) as error:
    print(f"Instance configuration: {error}",file=sys.stderr)
    sys.exit(1)
