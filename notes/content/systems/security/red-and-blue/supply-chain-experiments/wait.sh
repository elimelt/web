#!/usr/bin/env bash
# Which versions of npm know the setting min-release-age? Asks each one to
# resolve a package that is certainly younger than ten years. Installs nothing.
# usage: bash wait.sh > wait.txt    (needs the network, about a minute)
set -u
cd "$(mktemp -d)" || exit 1
echo 'min-release-age=3650' > .npmrc
for version in 10.9.9 11.9.0 11.10.0 12.0.2; do
  rm -f package-lock.json
  echo '{"name":"empty","version":"1.0.0","private":true}' > package.json
  said=$(npx -y "npm@$version" install astro --package-lock-only \
    --ignore-scripts --no-audit --no-fund 2>&1)
  if [ -e package-lock.json ]; then result="took it"; else result="refused it"; fi
  if grep -q 'Unknown project config "min-release-age"' <<< "$said"
  then result="$result, and warned that it doesn't know the setting"; fi
  printf 'npm %-9s%s\n' "$version" "$result"
done
