#!/usr/bin/env python3
"""Generate a local one-use SQL proposal, using a SCRAM verifier instead of cleartext SQL."""
import argparse
import base64
import datetime as dt
import hashlib
import getpass
import sys
import hmac
import secrets

def prepare(project, password, salt, now, suffix):
    role = f"nama_backup_{project}_{suffix}"
    rounds = 4096
    salted = hashlib.pbkdf2_hmac("sha256", password.encode("ascii"), salt, rounds)
    stored = hashlib.sha256(hmac.digest(salted,b"Client Key","sha256")).digest()
    server = hmac.digest(salted,b"Server Key","sha256")
    b64 = lambda x: base64.b64encode(x).decode("ascii")
    verifier = f"SCRAM-SHA-256${rounds}:{b64(salt)}${b64(stored)}:{b64(server)}"
    expiry = (now + dt.timedelta(minutes=45)).isoformat()
    setup = f"""BEGIN;
CREATE ROLE {role} LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS
  CONNECTION LIMIT 6 PASSWORD '{verifier}' VALID UNTIL '{expiry}';
GRANT pg_read_all_data TO {role};
ALTER ROLE {role} SET default_transaction_read_only = on;
COMMIT;"""
    cleanup = f"""ALTER ROLE {role} NOLOGIN NOBYPASSRLS PASSWORD NULL;
REVOKE pg_read_all_data FROM {role};
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='{role}' AND pid<>pg_backend_pid();
DROP ROLE {role};
SELECT count(*) AS roles_remaining FROM pg_roles WHERE rolname='{role}';"""
    return role,setup,cleanup

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project",choices=("demo","rassan"))
    args=parser.parse_args()
    if not sys.stdin.isatty():
        parser.error("Use a private interactive terminal.")
    password=getpass.getpass("Paste a newly generated password from your password manager (24+ ASCII characters): ")
    if len(password)<24 or not password.isascii() or not all(33<=ord(c)<=126 for c in password):
        parser.error("Use at least 24 printable ASCII characters without spaces.")
    if password != getpass.getpass("Confirm temporary password: "):
        parser.error("Passwords differ.")
    role,setup,cleanup=prepare(args.project,password,secrets.token_bytes(16),dt.datetime.now(dt.timezone.utc),secrets.token_hex(6))
    print("LOCAL PRIVATE TERMINAL ONLY. Keep the password in your password manager temporarily.")
    print("Role:",role)
    del password
    print("\nRun only on the matching Supabase project SQL Editor after review:\n"+setup)
    print("\nAfter success OR failure, execute cleanup in the same project:\n"+cleanup)
if __name__=="__main__":
    main()
