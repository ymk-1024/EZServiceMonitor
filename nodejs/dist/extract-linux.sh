#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
use_sudo=false
if [ "${1:-}" = "--sudo" ]; then
    use_sudo=true
    shift
fi

if [ "$#" -gt 2 ]; then
    printf 'Usage: sh %s [archive.tar.gz] [output-directory]\n' "$0" >&2
    exit 2
fi

archive=${1:-"$script_dir/EZServiceMonitor-linux-x64-web-login.tar.gz"}
archive_name=${archive##*/}
destination=${2:-"$script_dir/${archive_name%.tar.gz}"}

if [ ! -f "$archive" ]; then
    printf 'Archive not found: %s\n' "$archive" >&2
    exit 1
fi

# Create a fresh directory so existing .env and SQLite data are protected.
if [ "$use_sudo" = true ]; then
    sudo mkdir -m 0755 -- "$destination"
    sudo chown -h -- "$(id -u):$(id -g)" "$destination"
else
    mkdir -- "$destination"
fi

tar --extract --gzip --file="$archive" --directory="$destination" \
    --strip-components=1 --no-same-owner --no-same-permissions
chmod u+x -- "$destination/start.sh" "$destination/runtime/node"

printf 'Extracted to: %s\n' "$destination"
printf 'Launcher: %s/start.sh\n' "$destination"
