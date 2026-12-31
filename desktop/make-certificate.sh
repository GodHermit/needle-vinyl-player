#!/bin/sh
# yarn certificate [--replace]
# Makes the certificate that Needle is signed with, and saves it in the environment "production" on GitHub.
# The key is never written to this Mac, and GitHub does not show it again: there is no other copy.
# Needed only once: with another certificate, every installed Needle has to be downloaded again.
# The certificate is public in every copy of the app, so it contains nothing but the name "Needle".
set -eu

fail() {
  echo "$1" >&2
  exit 1
}

case ${1:-} in
  '' | --replace) ;;
  *) fail 'Usage: yarn certificate [--replace]' ;;
esac

repository=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
limited=$(gh api "repos/$repository/environments/production" --jq '.deployment_branch_policy != null' 2>/dev/null) ||
  fail "$repository has no environment \"production\" yet. CONTRIBUTING.md explains how to make it."
[ "$limited" = true ] || fail 'Every branch can use the environment "production". CONTRIBUTING.md explains how to limit it.'
secrets=$(gh secret list --repo "$repository" --env production --json name --jq '.[].name')
if [ "${1:-}" != --replace ] && echo "$secrets" | grep -qx NEEDLE_CERTIFICATE; then
  fail 'There is a certificate already. With a new one, everybody has to download Needle again.
If you want that, run: yarn certificate --replace'
fi

# Only in memory, and passed on without showing up in the list of processes.
key=$(/usr/bin/openssl genrsa 3072 2>/dev/null)
certificate=$(echo "$key" | /usr/bin/openssl req -x509 -new -key /dev/stdin -sha256 -days 9125 -subj /CN=Needle \
  -addext 'basicConstraints=critical,CA:false' -addext 'keyUsage=critical,digitalSignature' \
  -addext 'extendedKeyUsage=critical,codeSigning')
NEEDLE_PASSWORD=$(/usr/bin/openssl rand -hex 24)
export NEEDLE_PASSWORD
file=$(printf '%s\n%s\n' "$key" "$certificate" | /usr/bin/openssl pkcs12 -export -passout env:NEEDLE_PASSWORD | /usr/bin/base64)
echo "$file" | /usr/bin/base64 -d | /usr/bin/openssl pkcs12 -passin env:NEEDLE_PASSWORD -noout 2>/dev/null ||
  fail 'The certificate could not be made. Nothing was saved.'

save() {
  gh secret set "$1" --repo "$repository" --env production ||
    fail 'The certificate was not saved completely. Run this again: yarn certificate --replace'
}
printf %s "$NEEDLE_PASSWORD" | save NEEDLE_CERTIFICATE_PASSWORD
printf %s "$file" | save NEEDLE_CERTIFICATE

echo "Saved in the environment \"production\" of $repository:"
echo "$certificate" | /usr/bin/openssl x509 -noout -subject -enddate -fingerprint -sha1
