#!/bin/bash
# Проверяет обновление настоящим скачиванием с адреса из version.txt. Сначала сделайте push.
set -euo pipefail
cd "$(dirname "$0")"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
javac -encoding UTF-8 -d "$T" src/rf/labyrinth/Updater.java test/rf/labyrinth/UpdaterTest.java
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp "$T" rf.labyrinth.UpdaterTest ..
