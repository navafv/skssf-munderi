#!/bin/bash
set -Eeuo pipefail
umask 022
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

[[ $EUID == 0 && $# == 1 && $1 =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$ ]] ||
    { echo "Usage as root: switch-release.sh RELEASE_ID" >&2; exit 2; }
base=/srv/skssf
release="$base/releases/$1"
pool="$base/public-assets/assets"
dist="$release/frontend/dist"

exec 9<>"$base/shared/ops.lock"
flock -w 300 9
[[ -f $base/shared/maintenance && $(systemctl show -p ActiveState --value skssf-portal.service) == inactive ]] ||
    { echo "Enable maintenance and stop the portal before switching." >&2; exit 1; }
[[ $(realpath -e -- "$release") == "$release" && -x $release/.venv/bin/gunicorn &&
   -f $dist/index.html && -f $dist/sw.js && -d $dist/assets && -d $release/backend/staticfiles ]] ||
    { echo "The release or its prepared files are missing." >&2; exit 1; }
[[ -z $(find "$dist" -type l -print -quit) ]] || { echo "Frontend output contains a symlink." >&2; exit 1; }
[[ -z $(find "$dist" -name '.*' -print -quit) ]] || { echo "Frontend output contains hidden files." >&2; exit 1; }

install -d -m 0755 -- "$pool"
shopt -s nullglob
assets=("$dist"/assets/*)
(( ${#assets[@]} )) || { echo "The versioned asset directory is empty." >&2; exit 1; }
for asset in "${assets[@]}"; do
    name=${asset##*/}
    [[ -f $asset && $name =~ ^[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2|woff|png|jpg|jpeg|webp|svg|gif|avif)$ ]] ||
        { echo "A frontend asset is outside the versioned asset format." >&2; exit 1; }
    if [[ -e $pool/$name || -L $pool/$name ]]; then
        [[ -f $pool/$name && ! -L $pool/$name ]] && cmp -s -- "$asset" "$pool/$name" ||
            { echo "A retained asset has conflicting content." >&2; exit 1; }
    else
        install -m 0644 -- "$asset" "$pool/$name"
    fi
done

linkdir=$(mktemp -d "$base/.release-link.XXXXXXXX")
trap 'rm -rf -- "$linkdir"' EXIT
ln -s -- "$release" "$linkdir/current"
mv -Tf -- "$linkdir/current" "$base/current"
echo "Selected release $1. Maintenance remains enabled."
