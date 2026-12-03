#!/bin/bash
set -Eeuo pipefail
umask 077
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

case ${1:-} in
    '') update=0 ;;
    --for-update) update=1 ;;
    *) echo "Usage: backup.sh [--for-update]" >&2; exit 2 ;;
esac
[[ $EUID == 0 ]] || { echo "Run the backup through root-owned cron or a private administrative shell." >&2; exit 1; }

# Trusted, root-owned configuration without credentials.
source /etc/skssf/maintenance.conf
[[ $BACKUP_ROOT == /var/backups/* && $BACKUP_ROOT == "$(realpath -m -- "$BACKUP_ROOT")" ]] || exit 1
[[ $BACKUP_RETENTION_DAYS =~ ^[1-9][0-9]{0,2}$ ]] || exit 1
[[ $BACKUP_DB_NAME =~ ^[a-z_][a-z0-9_]*$ && $BACKUP_DB_USER == skssf ]] || exit 1
[[ $BACKUP_DB_PORT =~ ^[1-9][0-9]{0,4}$ && $BACKUP_DB_PORT -le 65535 && $BACKUP_SOCKET == /* ]] || exit 1
if ! grep -Fxq "POSTGRES_DB=$BACKUP_DB_NAME" /etc/skssf/portal.env ||
   ! grep -Fxq "POSTGRES_USER=$BACKUP_DB_USER" /etc/skssf/portal.env ||
   ! grep -Fxq "POSTGRES_PORT=$BACKUP_DB_PORT" /etc/skssf/portal.env ||
   ! grep -Fxq "POSTGRES_HOST=127.0.0.1" /etc/skssf/portal.env ||
   ! grep -Fxq "DJANGO_MEDIA_ROOT=/srv/skssf/shared/media" /etc/skssf/portal.env ||
   ! grep -Fxq "DJANGO_PRIVATE_MEDIA_ROOT=/srv/skssf/shared/private-media" /etc/skssf/portal.env; then
    echo "Backup settings must match the local database and media paths in /etc/skssf/portal.env." >&2
    exit 1
fi

service=skssf-portal.service
shared=/srv/skssf/shared
exec 9<>"$shared/ops.lock"
if (( update )); then
    flock -w 300 9
elif ! flock -n 9; then
    echo "Backup deferred because a portal operation is running." | logger -t skssf-backup
    exit 0
fi
if [[ -e $shared/maintenance ]]; then
    echo "An existing maintenance session owns this deployment." | logger -p daemon.warning -t skssf-backup
    exit 1
fi

stage=''
made_marker=0
resume_service=0
committed=0
finish() {
    local outcome=$?
    trap - EXIT
    if [[ -n $stage && -d $stage ]]; then rm -rf -- "$stage" || outcome=1; fi
    if (( update && committed )); then
        echo "Update backup complete; portal stays in maintenance." | logger -t skssf-backup || true
    elif (( made_marker )); then
        if (( resume_service )) && ! systemctl start "$service"; then
            echo "Portal restart failed; maintenance remains enabled." | logger -p daemon.err -t skssf-backup || true
            outcome=1
        else
            rm -f -- "$shared/maintenance" || outcome=1
        fi
    fi
    if (( outcome )); then echo "Portal backup failed or recovery needs attention." | logger -p daemon.err -t skssf-backup || true; fi
    exit "$outcome"
}
trap finish EXIT
trap 'exit 130' INT TERM HUP

install -d -m 0700 -- "$BACKUP_ROOT"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
destination="$BACKUP_ROOT/skssf-$stamp"
[[ ! -e $destination ]]
stage=$(mktemp -d "$BACKUP_ROOT/.incomplete.XXXXXXXX")
install -m 0644 /dev/null "$shared/maintenance"
made_marker=1
if systemctl is-active --quiet "$service"; then
    resume_service=1
fi
systemctl stop "$service"
[[ $(systemctl show -p ActiveState --value "$service") == inactive ]]

# The job lock excludes maintenance writers. The service is stopped until both
# captures finish, so application rows and private media share a quiet window.
release=$(readlink -f /srv/skssf/current)
[[ $release == /srv/skssf/releases/* && -d $release/backend ]]
(
    cd /
    /usr/sbin/runuser -u skssf -- /usr/bin/env -i PATH=/usr/bin:/bin \
        /usr/bin/pg_dump --no-password --format=custom --compress=6 \
        --host="$BACKUP_SOCKET" --port="$BACKUP_DB_PORT" --username="$BACKUP_DB_USER" \
        --dbname="$BACKUP_DB_NAME"
) > "$stage/database.dump"
tar --directory="$shared" --create --gzip --file="$stage/uploads.tar.gz" -- media private-media
printf 'utc=%s\nrelease=%s\ndatabase=%s\n' "$stamp" "${release##*/}" "$BACKUP_DB_NAME" > "$stage/backup.info"

mkdir -m 0700 "$stage/config"
for file in /etc/skssf/portal.env /etc/skssf/maintenance.conf /etc/nginx/sites-available/skssf-portal \
    /etc/nginx/snippets/skssf-headers.conf /etc/nginx/snippets/skssf-proxy.conf \
    /etc/systemd/system/skssf-portal.service /etc/cron.d/skssf-portal \
    "$release/backend/requirements.txt" "$release/.deploy-requirements.lock" "$release/frontend/package-lock.json"; do
    if [[ -f $file && ! -L $file ]]; then
        name=${file##*/}
        [[ $file != /etc/cron.d/skssf-portal ]] || name=skssf-portal.cron
        install -m 0600 -- "$file" "$stage/config/$name"
    fi
done
[[ -s $stage/config/portal.env ]]
tar -C "$stage/config" -czf "$stage/config.tar.gz" .
rm -rf -- "$stage/config"

[[ -s $stage/database.dump ]]
pg_restore --list "$stage/database.dump" >/dev/null
pg_restore --exit-on-error --file=/dev/null "$stage/database.dump"
gzip -t "$stage/uploads.tar.gz" "$stage/config.tar.gz"
tar -tzf "$stage/uploads.tar.gz" >/dev/null
tar -tzf "$stage/config.tar.gz" >/dev/null
(
    cd "$stage"
    sha256sum database.dump uploads.tar.gz config.tar.gz backup.info > SHA256SUMS
    sha256sum -c --status SHA256SUMS
)
mv -T -- "$stage" "$destination"
stage=''
committed=1
echo "Portal backup complete: ${destination##*/}" | logger -t skssf-backup

# Retention only sees completed backups created by this script and runs after publication.
shopt -s nullglob
retention_minutes=$((BACKUP_RETENTION_DAYS * 1440))
for candidate in "$BACKUP_ROOT"/skssf-*; do
    [[ $candidate != "$destination" && -d $candidate && ! -L $candidate && -f $candidate/SHA256SUMS ]] || continue
    [[ ${candidate##*/} =~ ^skssf-[0-9]{8}T[0-9]{6}Z$ ]] || continue
    if [[ -n $(find "$candidate" -maxdepth 0 -mmin "+$retention_minutes" -print) ]]; then
        rm -rf -- "$candidate"
    fi
done
