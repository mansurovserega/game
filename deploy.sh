#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker compose version >/dev/null
if [ ! -e .env ]; then
  case "${1:-}" in
    ""|*[!a-zA-Z0-9.-]*) echo 'Укажите домен без протокола: sh deploy.sh play.example.org'; exit 1 ;;
  esac
  umask 077
  code=$(openssl rand -hex 24)
  printf 'DOMAIN=%s\nINVITE_CODE=%s\nVK_APP_ID=\nVK_SECRET=\nVK_USERS=\n' "$1" "$code" > .env
  echo 'Код для регистрации сохранён в .env. Не публикуйте этот файл.'
fi
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
