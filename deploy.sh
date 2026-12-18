#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker compose version >/dev/null
if [ ! -e .env ]; then
  case "${1:-}" in
    ""|*[!a-zA-Z0-9.-]*) echo 'Укажите домен без протокола: sh deploy.sh play.example.org'; exit 1 ;;
  esac
  umask 077
  printf 'DOMAIN=%s\nVK_APP_ID=\nVK_SECRET=\nDATABASE_URL=\n' "$1" > .env
  echo 'Заполните VK_APP_ID и VK_SECRET в .env и повторите запуск.'
  exit 1
fi
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
