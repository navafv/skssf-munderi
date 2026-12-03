#!/bin/bash
set -Eeuo pipefail
umask 077
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH DJANGO_ENV=production DJANGO_ENV_FILE=/etc/skssf/portal.env

case ${1:-} in
    reminders) command=process_portal_reminders ;;
    sessions) command=clearsessions ;;
    inspect-orphans) command=prune_activity_uploads ;;
    *) echo "Usage: job.sh {reminders|sessions|inspect-orphans}" >&2; exit 2 ;;
esac

exec 9<>/srv/skssf/shared/ops.lock
if ! flock -n 9 || [[ -e /srv/skssf/shared/maintenance ]]; then
    echo "Portal job deferred during maintenance or another operation." | logger -t skssf-jobs
    exit 0
fi

cd /srv/skssf/current/backend
python=/srv/skssf/current/.venv/bin/python
if [[ $command == prune_activity_uploads ]]; then
    "$python" /srv/skssf/current/backend/manage.py "$command"
elif "$python" /srv/skssf/current/backend/manage.py "$command" >/dev/null 2>&1; then
    echo "Portal job finished: $command" | logger -t skssf-jobs
else
    echo "Portal job failed: $command" | logger -p daemon.err -t skssf-jobs
    exit 1
fi
