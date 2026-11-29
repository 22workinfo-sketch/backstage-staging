#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup script for BackStage VPS deployment
# Suggested crontab (runs daily at 03:30 AM):
#   30 3 * * * /path/to/BackStage/scripts/vps-backup-db.sh >> /var/log/botdesk-backup.log 2>&1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_DIR}"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

PG_CONTAINER="${PG_CONTAINER:-botdesk-pg}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-backstage_db}"
BACKUP_DIR="${BACKUP_DIR:-${REPO_DIR}/backups/db}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/${PG_DB}_${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting backup of ${PG_DB} from container ${PG_CONTAINER}..."

docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-}" "${PG_CONTAINER}" \
  pg_dump -U "${PG_USER}" -d "${PG_DB}" --no-owner --no-privileges \
  | gzip -9 > "${TMP_FILE}"

gzip -t "${TMP_FILE}"
if [ ! -s "${TMP_FILE}" ]; then
  rm -f "${TMP_FILE}"
  echo "Backup failed: output archive is empty." >&2
  exit 1
fi

mv "${TMP_FILE}" "${OUT_FILE}"
find "${BACKUP_DIR}" -type f -name "*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup saved: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
