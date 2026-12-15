#!/bin/sh

set -eu
umask 077

if [ "$#" -ne 1 ]; then
  echo "Usage: $0 <table_name>" >&2
  exit 2
fi

TABLE=$1
case "$TABLE" in
  ''|*[!A-Za-z0-9_]*)
    echo "Table name must contain only letters, numbers, and underscores." >&2
    exit 2
    ;;
esac

: "${DB_NAME:?Set DB_NAME to the database to back up}"
: "${DB_USER:?Set DB_USER to the database user}"
: "${DB_PWD:?Set DB_PWD to the database password}"

DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-3306}
BACKUP_DIR=${BACKUP_DIR:-/backups}

if ! command -v mysqldump >/dev/null 2>&1; then
  echo "mysqldump is required but was not found on PATH." >&2
  exit 1
fi

table_backup_dir="$BACKUP_DIR/$TABLE"
mkdir -p "$table_backup_dir"

timestamp=$(date -u '+%Y%m%dT%H%M%SZ')
backup_name="${timestamp}_$$.sql.gz"
backup_file="$table_backup_dir/$backup_name"
temporary_sql="$table_backup_dir/.${backup_name}.sql.tmp"
temporary_gzip="$table_backup_dir/.${backup_name}.gz.tmp"

cleanup() {
  rm -f "$temporary_sql" "$temporary_gzip"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

MYSQL_PWD=$DB_PWD mysqldump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --user="$DB_USER" \
  --single-transaction \
  --quick \
  --skip-lock-tables \
  --no-tablespaces \
  --add-drop-table \
  "$DB_NAME" "$TABLE" > "$temporary_sql"

gzip -c "$temporary_sql" > "$temporary_gzip"
mv "$temporary_gzip" "$backup_file"
rm -f "$temporary_sql"

for existing_backup in "$table_backup_dir"/*.sql.gz; do
  [ -e "$existing_backup" ] || continue
  [ "$existing_backup" = "$backup_file" ] || rm -f "$existing_backup"
done

trap - EXIT HUP INT TERM
echo "Created table backup: $backup_file"
