# syntax=docker/dockerfile:1
#
# Container SIPERMON untuk Vercel (runtime "container", lihat vercel.json).
# Dibangun dari folder utama repo: frontend/ (React + Vite) dan backend/ (Laravel).
# Database tetap Supabase dan berkas unggahan tetap Supabase Storage, jadi container ini tidak
# menyimpan data apa pun; isinya boleh hilang setiap kali Vercel menyalakan ulang server.

# ---- 1. Dependensi PHP (vendor/) -------------------------------------------------------------
FROM composer:2 AS vendor
WORKDIR /app/backend
COPY backend/composer.json backend/composer.lock ./
# Ekstensi (gd, pdo_pgsql, …) baru dipasang di tahap 3, jadi pemeriksaan platform dilewati di sini.
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist \
        --no-scripts --no-autoloader --ignore-platform-reqs
COPY backend/ ./
RUN composer dump-autoload --no-dev --optimize --no-scripts

# ---- 2. Tampilan React (hasil build ke backend/public/build) ---------------------------------
FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# vite.config.ts menulis ke ../backend/public/build. Lokasi akhirnya dicari lewat manifest.json lalu
# disalin ke /out/build, supaya tahap 3 tidak bergantung pada perbedaan path di lingkungan build.
RUN set -e; \
    mkdir -p ../backend/public; \
    npm run build; \
    MANIFEST="$(find / -xdev -path '*/build/manifest.json' -not -path '*/node_modules/*' 2>/dev/null | head -n 1)"; \
    if [ -z "$MANIFEST" ]; then echo 'Hasil build Vite (build/manifest.json) tidak ditemukan.' >&2; exit 1; fi; \
    echo "Hasil build Vite: $(dirname "$MANIFEST")"; \
    mkdir -p /out; \
    cp -r "$(dirname "$MANIFEST")" /out/build; \
    ls /out/build

# ---- 3. Server: FrankenPHP (Caddy + PHP 8.4) -------------------------------------------------
FROM dunglas/frankenphp:1-php8.4-bookworm AS runtime

RUN install-php-extensions pdo_pgsql pgsql intl zip gd bcmath exif opcache \
    && apt-get update && apt-get install -y --no-install-recommends libcap2-bin \
    && rm -rf /var/lib/apt/lists/* \
    && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && printf '%s\n' \
        'expose_php = Off' \
        'memory_limit = 512M' \
        'max_execution_time = 120' \
        'upload_max_filesize = 8M' \
        'post_max_size = 8M' \
        'opcache.validate_timestamps = 0' \
        > "$PHP_INI_DIR/conf.d/zz-sipermon.ini"

WORKDIR /app
COPY --from=vendor /app/backend /app
COPY --from=frontend /out/build /app/public/build
COPY deploy/vercel/Caddyfile /etc/frankenphp/Caddyfile

# Folder kerja Laravel (isinya sementara), daftar paket Laravel, lalu jalankan sebagai www-data
# (bukan root) dengan izin membuka port 80.
RUN mkdir -p storage/app/private storage/app/public storage/app/tmp \
        storage/framework/cache/data storage/framework/sessions storage/framework/views \
        storage/logs bootstrap/cache \
    && rm -f bootstrap/cache/*.php \
    && php artisan package:discover --ansi \
    && chown -R www-data:www-data storage bootstrap/cache /config/caddy /data/caddy \
    && setcap CAP_NET_BIND_SERVICE=+eip /usr/local/bin/frankenphp

# Nilai bawaan produksi. Rahasia (APP_KEY, DB_*, AWS_*, CRON_SECRET) diisi di Environment Variables Vercel.
ENV PORT=80 \
    APP_ENV=production \
    APP_DEBUG=false \
    LOG_CHANNEL=stderr \
    SESSION_DRIVER=database \
    SESSION_SECURE_COOKIE=true \
    CACHE_STORE=database \
    QUEUE_CONNECTION=sync \
    SIPERMON_UPLOAD_DISK=s3 \
    SIPERMON_MAKS_BERKAS_KB=4096 \
    SIPERMON_MAKS_LAMPIRAN_KB=4096 \
    TRUSTED_PROXIES=*

USER www-data
EXPOSE 80
CMD ["frankenphp", "run", "--config", "/etc/frankenphp/Caddyfile"]
