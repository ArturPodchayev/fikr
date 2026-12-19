# Исходящий прокси к Able ID

Able (`faceid-back.theable.tech`) отдаёт `403 Forbidden — Request forbidden by
administrative rules` на запросы из функций Vercel (регион `hkg1`). Обход —
собственный reverse-proxy на нашей ВМ `46.101.153.251`: Vercel ходит на
`https://able.fikrhaq.uz`, ВМ проксирует на Able со своего IP.

- Проксируется **только** `faceid-back.theable.tech` и только пути `/check/*`, только POST.
- Доступ — по заголовку `x-able-proxy-token` (значение = env `ABLE_PROXY_TOKEN`
  на Vercel и строка в `/etc/nginx/able-token.map` на ВМ). Нет заголовка — 403.
- Заголовок до Able не доходит (вырезается), тела запросов не логируются.
- Вебхук Able остаётся на Vercel: `https://www.fikrhaq.uz/api/able/webhook` —
  входящий трафик не блокируется, прокси ему не нужен.
- Нет `ABLE_PROXY_TOKEN` — заголовок не отправляется, код ходит напрямую
  (так работает локально и в `npm run able:check`, если ВМ не нужна).

## 0. Проверить, что с ВМ Able вообще отвечает

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  -H 'content-type: application/json' -d '{}' \
  https://faceid-back.theable.tech/check/start/second
```

`403` — IP ВМ тоже в блоке, прокси не поможет (нужен другой адрес/регион).
Любой другой код (400/401/500) — IP проходит, продолжаем.

## 1. DNS

В панели billur.com добавить A-запись: `able.fikrhaq.uz → 46.101.153.251`.
Если DNS долго, временно подойдёт `46-101-153-251.sslip.io` (та же схема,
имя подставить везде вместо `able.fikrhaq.uz`).

## 2. nginx и сертификат

```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw --force enable
```

Токен (печатать не нужно, сразу в файл и в буфер):

```bash
TOKEN=$(openssl rand -hex 32)
printf '"%s" 1;\n' "$TOKEN" | sudo tee /etc/nginx/able-token.map > /dev/null
sudo chmod 640 /etc/nginx/able-token.map
echo "$TOKEN"   # один раз скопировать в env Vercel и закрыть терминал
```

Конфиг `/etc/nginx/sites-available/able-proxy`:

```nginx
map $http_x_able_proxy_token $able_ok {
    default 0;
    include /etc/nginx/able-token.map;
}

limit_req_zone $binary_remote_addr zone=able:10m rate=30r/m;

server {
    listen 80;
    server_name able.fikrhaq.uz;
    location / { return 404; }
}

server {
    listen 443 ssl;
    http2 on;
    server_name able.fikrhaq.uz;

    # ssl_certificate / ssl_certificate_key допишет certbot

    access_log /var/log/nginx/able-proxy.log;

    location ^~ /check/ {
        if ($able_ok = 0) { return 403; }
        limit_except POST { deny all; }
        limit_req zone=able burst=10 nodelay;
        client_max_body_size 64k;

        proxy_pass https://faceid-back.theable.tech;
        proxy_ssl_server_name on;
        proxy_ssl_name faceid-back.theable.tech;
        proxy_set_header Host faceid-back.theable.tech;
        proxy_set_header x-able-proxy-token "";
        proxy_set_header X-Forwarded-For "";
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_connect_timeout 10s;
        proxy_read_timeout 20s;
    }

    location / { return 404; }
}
```

```bash
sudo ln -sf /etc/nginx/sites-available/able-proxy /etc/nginx/sites-enabled/able-proxy
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d able.fikrhaq.uz --redirect -m <почта> --agree-tos -n
sudo nginx -t && sudo systemctl reload nginx
```

## 3. Проверка прокси

```bash
# без токена — 403 от нас
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://able.fikrhaq.uz/check/start/second

# с токеном — код от Able (не 403 с текстом administrative rules)
curl -s -X POST -H 'content-type: application/json' \
  -H "x-able-proxy-token: $TOKEN" -d '{}' \
  https://able.fikrhaq.uz/check/start/second | head -c 300
```

## 4. env на Vercel (Production)

| Переменная | Значение |
|---|---|
| `ABLEID_BASE_URL` | `https://able.fikrhaq.uz` |
| `ABLE_PROXY_TOKEN` | токен из шага 2 |

Остальные (`ABLEID_MODE=live`, `ABLEID_PROJECT_ID`, `ABLEID_SECRET`) не меняются.
После правки env — redeploy; в `/api/health` поле `able.proxy` станет `true`,
`able.host` — `able.fikrhaq.uz`.

## 5. Если Able вернёт прокси обратно в белый список

Убрать `ABLE_PROXY_TOKEN` и вернуть `ABLEID_BASE_URL=https://faceid-back.theable.tech`.
Код ходит напрямую, ВМ можно выключить.
