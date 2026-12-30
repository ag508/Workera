# Putting Workera online

| Part | Runs on | Address |
|---|---|---|
| Website (`frontend`) | AWS Amplify, app `workera`, Mumbai (`ap-south-1`) | `https://workera.kauzway.com` |
| Backend (`backend`) and PostgreSQL | Docker on the Ubuntu server, folder `~/workera` | `https://api-workera.kauzway.com` |

The backend can't run on Amplify: it needs live connections, timers and a server that is always on.

## What a release does

Publish a release on GitHub (**Releases > Draft a new release**, a new tag such as `v1.0.0`). A pre-release does nothing.
`.github/workflows/release.yml` then does this, and stops at the first step that fails:

1. Runs the backend tests and the website's type and lint checks.
2. Builds the backend image, starts it once with an empty database, and publishes it on Docker Hub as `v1.0.0` and `latest`.
3. The server looks for a new image every five minutes, saves the database and starts it. If it does not run, the server goes back to the one before.
4. Waits up to 20 minutes until the server's `/health` shows `v1.0.0`, then updates the website.

The server fetches the image itself, so GitHub needs no access to it and no port has to be open for that.

## The server

Needs Docker with the compose plugin, usable without `sudo`.

```bash
# on your computer, in the project folder
ssh USER@SERVER mkdir -p workera
scp deploy/compose.yaml deploy/.env.example deploy/*.sh USER@SERVER:workera/

# on the server
bash ~/workera/setup.sh      # creates .env with new secrets
nano ~/workera/.env          # WORKERA_IMAGE, TUNNEL_TOKEN and the keys
bash ~/workera/setup.sh      # starts everything, and turns on updates and nightly backups
```

`setup.sh` needs a published image, so the first release comes before its second run. That release's website step
waits 20 minutes for the server; if it gives up, use **Re-run failed jobs** on GitHub.

- **Look:** `cd ~/workera && docker compose ps`, `docker compose logs -f api`, `cat update.log`
- **After changing `.env`:** `docker compose up -d`
- **`compose.yaml` and the scripts** are not part of a release. Copy them again when they change.
- **Backups:** `~/workera/backups`, the newest 14, on the same disk. Copy them somewhere else as well.
- **Keep a copy of `.env`.** Without `SETTINGS_SECRET`, the Google, Zoom and mailbox keys that companies saved can't be read.
- **An older version:** set `WORKERA_IMAGE=.../workera-backend:v1.0.0`, then `docker compose up -d`. Updates stop until it says `latest` again. Database changes are not undone; for that, restore a backup (command in `backup.sh`).
- Run only one backend: live updates reach only the people connected to the same one.

### Reaching it from the internet

The server is behind NAT, so a Cloudflare Tunnel brings the visitors in. It only needs outgoing connections (port 7844);
nothing has to be opened on the router.

1. Add the domain in Cloudflare (Free plan) and check the DNS records **before** changing the nameservers, above all
   the website and mail (`MX`, `TXT`) records. Leave all of them on **DNS only** (grey cloud).
2. Enter Cloudflare's two nameservers where the domain is registered, and wait until Cloudflare shows it as active.
3. **Networking > Tunnels > Create a tunnel**, for example `workera`. Only copy the token from the command it shows (the long text
   after `--token`); don't run the command, because the tunnel runs in Docker.
4. In the tunnel: **Routes > Add route > Published application**, subdomain `api-workera`, service URL `http://api:3001`.
   This adds the DNS record by itself.
5. On the server, put the token in `~/workera/.env` as `TUNNEL_TOKEN=...`, then `docker compose up -d`.
6. `https://api-workera.kauzway.com/health` answers with the version.

The name has only one level (`api-workera`, not `api.workera`), because Cloudflare's free certificate covers no more.

### Google sign-in for calendars

Add `https://workera.kauzway.com/oauth/google` as an authorized redirect address to the client in Google Cloud.

## GitHub

In the repository: **Settings > Secrets and variables > Actions**.

| Kind | Name | Value |
|---|---|---|
| Variable | `DOCKERHUB_USERNAME` | the Docker Hub account |
| Secret | `DOCKERHUB_TOKEN` | a Docker Hub access token with read and write rights |
| Variable | `API_URL` | `https://api-workera.kauzway.com` |
| Variable | `AWS_REGION` | `ap-south-1` |
| Variable | `AWS_ROLE_ARN` | the role below |

Also create an environment named `production` (**Settings > Environments**) and limit it to tags like `v*`.

The workflow signs in to AWS without a stored key, with the role `workera-github-release`. Only jobs of this repository in the
`production` environment can use it, and it can only deploy the app `workera`. Its address for `AWS_ROLE_ARN`:

```powershell
aws iam get-role --role-name workera-github-release --query Role.Arn --output text
```

## The website by hand

```powershell
aws amplifygen3 deploy --filter frontend                    # preview
aws amplifygen3 deploy --filter frontend --env production
```

- Addresses are built in, so deploy again after changing one: `aws amplifygen3 var set NEXT_PUBLIC_API_URL https://... --app workera -e production`
- Domain: `aws amplifygen3 domain get workera.kauzway.com --app workera` shows its state and the DNS records it needs. They must be **DNS only** in Cloudflare.
- The build command is saved in Amplify too. Change it in `frontend/amplify.jsonc` and with `aws amplifygen3 app edit --app workera --build-command "..."`.
- The adapter stays at 1.1.0: Amplify refuses two of the routes that 1.1.1 writes for this site.
