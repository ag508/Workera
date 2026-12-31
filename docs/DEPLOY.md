# Putting Workeon online

The product was called Workera until December 2026. People see the new name everywhere; it is set in `frontend/lib/company.ts`
and `backend/src/common/brand.ts`. These internal names stay `workera`, because data and access depend on them: the server
folder, its Docker project and database, the Docker Hub image, the Cloudflare Worker, the Amplify app and the AWS role.

| Part | Runs on | Address |
|---|---|---|
| Website (`frontend`) | AWS Amplify, app `workera`, Mumbai (`ap-south-1`) | `https://workeon.kauzway.com` |
| Backend (`backend`) and PostgreSQL | Docker on the Ubuntu server, folder `~/workera` | `https://workera-api.shy-recipe-61ff.workers.dev` |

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

Run it before the first release: the server looks every five minutes and starts the backend once the image is on Docker Hub.
A release's website step waits 20 minutes for the server; if it gives up, use **Re-run failed jobs** on GitHub.

- **Look:** `cd ~/workera && docker compose ps`, `docker compose logs -f api`, `cat update.log`
- **After changing `.env`:** `docker compose up -d`
- **`compose.yaml` and the scripts** are not part of a release. Copy them again when they change.
- **Backups:** `~/workera/backups`, the newest 14, on the same disk. Copy them somewhere else as well.
- **Keep a copy of `.env`.** Without `SETTINGS_SECRET`, the Google, Zoom and mailbox keys that companies saved can't be read.
- **An older version:** set `WORKERA_IMAGE=.../workera-backend:v1.0.0`, then `docker compose up -d`. Updates stop until it says `latest` again. Database changes are not undone; for that, restore a backup (command in `backup.sh`).
- Run only one backend: live updates reach only the people connected to the same one.

### Reaching it from the internet

```
browser > Cloudflare Worker (workera-api.shy-recipe-61ff.workers.dev) > tunnel > server at home
```

The server is behind NAT. The tunnel only needs outgoing connections (UDP port 7844), so nothing has to be opened on the
router. `kauzway.com` stays at BigRock: a normal tunnel address would need the whole domain at Cloudflare, but a Worker has
an address of its own. Nobody sees it except in job feeds and the browser's developer tools.

1. **Tunnel:** in the Cloudflare dashboard, **Workers VPC > Tunnels > Create**, name `workera`. Only copy the token from the
   command it shows (the long text at the end); don't run the command, because the tunnel runs in Docker.
2. **Server:** put it in `~/workera/.env` as `TUNNEL_TOKEN=...`, then `docker compose up -d`.
3. **Service and Worker,** on your computer:

   ```powershell
   cd deploy\worker
   npx wrangler login
   npx wrangler vpc service create workera-api --type http --hostname api --http-port 3001 --tunnel-id TUNNEL_ID
   # put the id it shows into wrangler.jsonc as service_id
   npx wrangler deploy
   ```

4. **Tell the others the address** that `wrangler deploy` shows: `PUBLIC_API_URL` on the server, `API_URL` on GitHub, and
   `NEXT_PUBLIC_API_URL` in Amplify (command below).
5. `https://workera-api.shy-recipe-61ff.workers.dev/health` answers with the version.

Free limits: 100,000 requests a day for the Cloudflare account, after that requests fail until midnight UTC. Workers VPC is
in beta and free for now. If either becomes a problem, a domain of its own at Cloudflare (about $8 to $14 a year) with a normal
tunnel address replaces the Worker.

### Google sign-in for calendars

Add `https://workeon.kauzway.com/oauth/google` as an authorized redirect address to the client in Google Cloud.

## GitHub

In the repository: **Settings > Secrets and variables > Actions**.

| Kind | Name | Value |
|---|---|---|
| Variable | `DOCKERHUB_USERNAME` | the Docker Hub account |
| Secret | `DOCKERHUB_TOKEN` | a Docker Hub access token with read and write rights |
| Variable | `API_URL` | the address of the Worker, without `/` at the end |
| Variable | `AWS_REGION` | `ap-south-1` |
| Variable | `AWS_ROLE_ARN` | the role below |

Also create an environment named `production` (**Settings > Environments**) and limit it with a rule of type **Tag**, `v*`. A branch rule
with the same name refuses every release.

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
- Domain: `aws amplifygen3 domain get workeon.kauzway.com --app workera` shows its state and the three DNS records it needs at BigRock.
- The build command is saved in Amplify too. Change it in `frontend/amplify.jsonc` and with `aws amplifygen3 app edit --app workera --build-command "..."`.
- The adapter stays at 1.1.0: Amplify refuses two of the routes that 1.1.1 writes for this site.
