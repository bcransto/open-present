#!/bin/bash
#
# Runs the browser tests on Linux, in a container, from a Mac.
#
#   tests/in-linux.sh                     the whole suite
#   tests/in-linux.sh polygons -g "name"  as `npx playwright test` takes them
#
# GitHub runs the browser tests on Linux, where the fonts are other fonts: a
# word is another width, a line wraps in another place, and a scrollbar leaves
# the page at another scale. A test that passes on the Mac can fail there. This
# runs them here first, in the image Playwright publishes for the version of
# it this project uses, which has the browser and the fonts GitHub's run
# installs. It needs Docker, or OrbStack. The image is fetched the first time,
# and is about two and a half gigabytes.
#
# The tests run on a copy of the working tree, so nothing here is written to,
# and what the run saw (test-results/) is lost with the container. The
# project's packages for Linux are kept between runs in a Docker volume,
# op-linux-cache, since the ones in node_modules here are built for the Mac.
#
# It is not GitHub's machine. On a Mac with Apple's chip the container is
# arm64 where GitHub is x86-64, and the picture of the page of pictures
# (v2 pictures, page 1) differs there by a few hundred pixels: four tests fail
# on that and on nothing else, here and on the code before any change. Any
# other failure is a real one.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$REPO/node_modules/@playwright/test/package.json').version")"

docker run --rm --ipc=host -v "$REPO":/src:ro -v op-linux-cache:/cache "mcr.microsoft.com/playwright:v$VERSION-noble" bash -c '
  set -e
  mkdir -p /work && cd /src
  tar cf - --exclude=./node_modules --exclude=./dist --exclude=./test-results --exclude=./.git . | tar xf - -C /work
  cd /work && mkdir -p /cache/node_modules && ln -s /cache/node_modules node_modules
  npm install --no-audit --no-fund --prefer-offline >/tmp/npm.log 2>&1 || { cat /tmp/npm.log; exit 1; }
  # Not as root, whom no folder can refuse: one test needs a folder that cannot be written.
  chown -R pwuser /work /cache
  HOME=/home/pwuser exec setpriv --reuid=pwuser --regid=pwuser --init-groups npx playwright test "$@"
' in-linux "$@"
