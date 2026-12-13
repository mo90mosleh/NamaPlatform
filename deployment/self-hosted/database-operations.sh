# Functions loaded by namactl after validating the instance and selecting its project.

verify_backup() {
  local backup_dir
  backup_dir=$(realpath -e -- "$1")
  [[ -f "$backup_dir/database.dump" && -f "$backup_dir/scope.txt" && -f "$backup_dir/SHA256SUMS" ]] ||
    die 'Expected database.dump, scope.txt and SHA256SUMS.'
  (
    cd -- "$backup_dir"
    sha256sum database.dump scope.txt | cmp - SHA256SUMS
  ) || die 'Backup checksum mismatch.'
  docker run --rm -i --network none \
    postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9 \
    pg_restore --file=/dev/null < "$backup_dir/database.dump"
  printf 'Backup checksums and archive decoding verified.\n'
}

backup() (
  checked_db
  local root=$NAMA_INSTANCE/backups stage destination
  mkdir -p -- "$root"
  exec 9>"$root/.lock"
  flock -x 9
  stage=$(mktemp -d "$root/.partial.XXXXXX")
  trap 'rm -rf -- "$stage"' EXIT
  destination="$root/backup-$(date -u +%Y%m%dT%H%M%SZ)-${stage##*.}"
  compose exec -T -u postgres db pg_dump -U postgres -d "$NAMA_DB_NAME" \
    --format=custom --compress=6 --exclude-schema=nama_instance > "$stage/database.dump"
  printf '%s\n%s\n' "$NAMA_DEPLOYMENT_ID" "$NAMA_ORG_ID" > "$stage/scope.txt"
  (cd -- "$stage" && sha256sum database.dump scope.txt > SHA256SUMS)
  verify_backup "$stage"
  mv -T -- "$stage" "$destination"
  printf 'Backup saved at %s\n' "$destination"
  mapfile -t expired < <(find "$root" -mindepth 1 -maxdepth 1 -type d \
    -name 'backup-????????T??????Z-??????' -printf '%f\n' | sort -r | tail -n "+$((NAMA_BACKUP_KEEP+1))")
  if (("${#expired[@]}")); then
    for name in "${expired[@]}"; do rm -rf -- "$root/$name"; done
  fi
)

restore() (
  [[ "$NAMA_MODE" == local ]] || die 'Restore requires a separate local-mode instance and project.'
  [[ -z "$(compose ps --status running -q auth rest account gateway)" ]] ||
    die 'Restore requires only the destination PostgreSQL container to be running.'
  local backup_dir
  backup_dir=$(realpath -e -- "$1")
  verify_backup "$backup_dir"
  printf '%s\n%s\n' "$NAMA_DEPLOYMENT_ID" "$NAMA_ORG_ID" | cmp - "$backup_dir/scope.txt" ||
    die 'Backup belongs to a different deployment or organization.'
  wait_db
  [[ "$(pg -Atqc "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname in ('public','auth','portal_auth','nama_commercial','nama_migrations')")" == 0 ]] ||
    die 'Destination is not empty. Refusing to overwrite application or Auth objects.'
  local temp
  temp=$(compose exec -T -u postgres db mktemp -d /tmp/nama-restore.XXXXXX)
  [[ "$temp" =~ ^/tmp/nama-restore\.[a-zA-Z0-9]+$ ]] || die 'Unexpected restore staging path.'
  trap 'compose exec -T -u postgres db rm -rf -- "$temp"' EXIT
  compose exec -T -u postgres db sh -ec 'cat > "$1/archive"' sh "$temp" < "$backup_dir/database.dump"
  compose exec -T -u postgres db sh -ec '
    pg_restore --list "$1/archive" > "$1/toc"
    sed -E "/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - (auth|public) /d" "$1/toc" > "$1/restore"
    pg_restore --exit-on-error --single-transaction --use-list="$1/restore" -U postgres -d "$2" "$1/archive"
  ' sh "$temp" "$NAMA_DB_NAME"
  checked_db
  pg -Atq -v org="$NAMA_ORG_ID" -v deployment="$NAMA_DEPLOYMENT_ID" <<'SQL' >/dev/null
select 1 / count(*)::integer from nama_commercial.deployment
where deployment_id=:'deployment' and organization_id=:'org';
SQL
  printf 'Restored and verified deployment scope in isolated project %s.\n' "$NAMA_PROJECT"
)

schedule() {
  python3 - "$package/namactl" "$NAMA_INSTANCE" "$NAMA_PROJECT" <<'PY'
from pathlib import Path
import os, sys
command, instance, project = sys.argv[1:]
directory=Path(os.environ.get("XDG_CONFIG_HOME",Path.home()/".config"))/"systemd/user"
directory.mkdir(parents=True,exist_ok=True)
unit="nama-backup-"+project
def quote(value):
    return '"' + value.replace("\\","\\\\").replace('"','\\"').replace('%','%%') + '"'
(directory/(unit+".service")).write_text("[Unit]\nDescription=Backup NamaPlatform "+project+
    "\n[Service]\nType=oneshot\nEnvironment="+quote("NAMA_INSTANCE_DIR="+instance)+
    "\nExecStart="+quote(command)+" backup\n")
(directory/(unit+".timer")).write_text("[Unit]\nDescription=Schedule NamaPlatform backups\n"+
    "[Timer]\nOnCalendar=*-*-* 02:15:00\nPersistent=true\nRandomizedDelaySec=15min\n"+
    "[Install]\nWantedBy=timers.target\n")
print("Enable with: systemctl --user daemon-reload && systemctl --user enable --now "+unit+".timer")
PY
}
