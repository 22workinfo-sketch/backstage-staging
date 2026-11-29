# VPS All-in-One Migration Guide (Web + PostgreSQL 18 + Bot + SSL)

This guide migrates **botdek.io**, the **Neon PostgreSQL 18** database (`proud-meadow-96442194`), **media objects**, and the **Telegram Bot Runner** onto a single Hostinger VPS (`187.127.204.46`).

---

## 0. Check Prerequisites on VPS

SSH into the VPS and navigate to your repository directory:

```bash
cd ~/BackStage   # or wherever BackStage is cloned
git pull origin master
```

Check if ports `80` and `443` are free or already used by Nginx/Traefik/Apache:

```bash
ss -tulpn | grep -E ':80 |:443 ' || echo "Ports 80/443 are free"
```

Check VPS available RAM (recommended `>= 2 GB` or configure a 2 GB swap file if Docker `next build` runs out of memory):

```bash
free -h
```

---

## 1. Export Current Database & Copy Media from Neon

### A. Export Neon PostgreSQL 18 using Docker (avoids host pg_dump version mismatch)

Set your **direct** Neon connection string in a shell variable (never commit it):

```bash
export NEON_DIRECT_URL="postgresql://neondb_owner:<PASSWORD>@ep-...ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
mkdir -p backups
docker run --rm postgres:18-alpine \
  pg_dump "${NEON_DIRECT_URL}" --no-owner --no-privileges --clean --if-exists \
  > backups/neon_backup.sql
ls -lh backups/neon_backup.sql
```

> Confirm `backups/neon_backup.sql` is non-empty (~30–40 MB or more) and shows zero errors.

---

## 2. Create Production `.env` on VPS

```bash
cp .env.vps.example .env
nano .env
```

Fill in:
1. `POSTGRES_PASSWORD`: strong random password (`openssl rand -hex 24`)
2. `DATABASE_URL`: `postgresql://backstage:<SAME_POSTGRES_PASSWORD>@postgres:5432/backstage_db?schema=public&connection_limit=25&pool_timeout=20`
3. `ADMIN_SESSION_SECRET` & `BOT_TOKEN_ENCRYPTION_KEY`: **exact values copied from Hostinger Web Hosting `.env`**
4. Temporarily set `S3_ENDPOINT`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` if you have media stored in Neon Object Storage (`backstage-media`) or Cloudflare R2 and want to pull them onto the VPS.

---

## 3. Start Local Postgres 18 & Restore Neon Backup

Stop the standalone bot runner first **after** Postgres + Web are ready, OR stop it right before restoring + starting the full stack so only one bot runner ever polls Telegram:

```bash
# 1. Start local PostgreSQL 18 first
docker compose -f docker-compose.prod.yml up -d postgres

# Wait until healthy
docker compose -f docker-compose.prod.yml ps

# 2. Restore Neon SQL dump into local PostgreSQL 18
source .env
cat backups/neon_backup.sql | docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD}" botdesk-pg \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}"
```

Verify row counts match:

```bash
docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" botdesk-pg \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -c "SELECT COUNT(*) AS bots FROM bots; SELECT COUNT(*) AS admins FROM admin_users; SELECT COUNT(*) AS media FROM stored_media;"
```

---

## 4. Download Existing S3 / Neon Object Storage Media to VPS Volume (if applicable)

Build `botdesk-bot` image and run the sync script inside the `botdesk_uploads` volume:

```bash
docker compose -f docker-compose.prod.yml build botdesk-bot
docker compose -f docker-compose.prod.yml run --rm --no-deps botdesk-bot \
  node node_modules/tsx/dist/cli.mjs scripts/sync-s3-to-local.ts
```

Once sync completes with `Failed=0`, ensure `.env` sets:

```env
STORAGE_PROVIDER="local"
```

*(and comment out or remove the temporary `S3_*` variables so `STORAGE_PROVIDER="local"` is unmistakable).*

---

## 5. Stop Old Standalone Bot Runner & Launch Full VPS Stack

### Option A: Ports 80/443 are FREE (use included Caddy auto-HTTPS)

```bash
docker compose -f docker-compose.bot.yml down
docker compose -f docker-compose.prod.yml --profile caddy up -d --build
```

### Option B: VPS already runs Nginx on ports 80/443

```bash
docker compose -f docker-compose.bot.yml down
docker compose -f docker-compose.prod.yml up -d --build
```

Then configure an Nginx server block on the host:

```nginx
server {
    listen 80;
    server_name botdek.io;

    client_max_body_size 260M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Enable HTTPS with Certbot (`certbot --nginx -d botdek.io`).

---

## 6. Pre-DNS Verification & Cutover

1. Verify Web + DB health locally on the VPS before touching DNS:

   ```bash
   curl -s http://127.0.0.1:3000/api/health
   docker compose -f docker-compose.prod.yml logs -n 40 botdesk-bot
   ```

   Expect `{"status":"healthy",...,"registeredBots":7}` and active bot logs without `409 Conflict`.

2. Update DNS at Hostinger:
   - Point `botdek.io` **A record** to `187.127.204.46`.
   - Wait 5–30 minutes for DNS + automatic TLS certificate issuance (`https://botdek.io`).

3. Test login and view a previously uploaded media post at `https://botdek.io`.

4. Set up daily database backups via cron:

   ```bash
   chmod +x scripts/vps-backup-db.sh
   (crontab -l 2>/dev/null; echo "30 3 * * * $(pwd)/scripts/vps-backup-db.sh >> /var/log/botdesk-backup.log 2>&1") | crontab -
   ```

5. Once `https://botdek.io` is verified stable for 24–48 hours, you can delete/pause the Neon project (`proud-meadow-96442194`) and downgrade/cancel Hostinger Web Hosting renewal.
