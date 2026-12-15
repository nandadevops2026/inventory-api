# inventory-api: a Jenkins practice project

A small but realistic service for learning Jenkins end to end: a Node.js
REST API, a PostgreSQL database whose schema is managed by Flyway
migrations, unit and integration tests, a Docker image, and a pipeline that
takes a commit all the way to a production database deployment.

It plays the same role as KodeKloud's Solar System app, with one change made
for database professionals: the database is a first-class part of the
pipeline. Schema changes are versioned, tested against a throwaway
PostgreSQL, backed up and applied by Jenkins.

## What is in the repository

| Path | What it is | Used from module |
| --- | --- | --- |
| `src/` | Express API: products and stock movements | 4 |
| `public/index.html` | A one-page UI that shows the build and environment it runs in | 6 |
| `db/migrations/` | Flyway migrations V1 to V3 (schema, seed data, stock tracking) | 6 |
| `test/unit/` | 19 Mocha tests against a fake repository, no database needed | 4 |
| `test/integration/` | 6 Mocha tests against a real, migrated PostgreSQL | 6 |
| `Dockerfile` | Production image, non-root, with build metadata baked in | 6 |
| `docker-compose.yml` | Run app + database + migrations on your laptop, no Jenkins | 1 |
| `scripts/` | Migration checks, deploy (backup, migrate, replace container), smoke test | 7 |
| `pipelines/` | One Jenkinsfile per module, from hello world upwards | 2 to 6 |
| `Jenkinsfile` | The full delivery pipeline (the capstone) | 7 |
| `jenkins-lab/` | The lab: Jenkins controller, registry, staging and prod databases | 1 |

## The API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/health` | Liveness: the process is up (no database call) |
| GET | `/ready` | Readiness: database reachable, returns the Flyway schema version |
| GET | `/version` | Version, git commit and Jenkins build number of the running image |
| GET | `/api/products` | All products with stock on hand |
| GET | `/api/products/:sku` | One product |
| POST | `/api/products` | Create `{ "sku", "name", "unit_price" }` |
| POST | `/api/products/:sku/stock` | Move stock `{ "qty_change": 5, "reason": "received" }`, in one transaction |

## Try it without Jenkins first

```bash
docker compose up --build        # PostgreSQL, then Flyway, then the app
curl localhost:3000/ready        # {"status":"ready","schema_version":"3"}
open http://localhost:3000       # the UI
docker compose down -v
```

Every stage of the pipeline is one of these steps, automated.

Local development without Docker needs Node.js 20 or newer:

```bash
npm ci
npm test                         # unit tests
npm run coverage                 # unit tests + coverage gate (70% lines)
DATABASE_URL=postgresql://inventory:inventory@localhost:5432/inventory \
  npm run test:integration       # needs the compose database running
```

## Setting up the Jenkins lab on the RHEL VM

1. Install Docker CE (RHEL ships Podman, which this lab does not use):

   ```bash
   sudo dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
   sudo dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
   sudo systemctl enable --now docker
   sudo usermod -aG docker $USER      # log out and back in
   ```

2. Create the Jenkins home on the host, owned by uid 1000 (the `jenkins`
   user inside the container):

   ```bash
   sudo mkdir -p /var/jenkins_home
   sudo chown 1000:1000 /var/jenkins_home
   ```

3. Configure and start the lab:

   ```bash
   cd jenkins-lab
   cp .env.example .env
   getent group docker | cut -d: -f3   # put this number in .env as DOCKER_GID
   docker compose up -d --build
   sudo firewall-cmd --add-port=8080/tcp --permanent && sudo firewall-cmd --reload
   ```

4. Open `http://<vm-ip>:8080` and unlock Jenkins with:

   ```bash
   docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
   ```

   The plugins in `plugins.txt` are already installed, so pick "Select
   plugins to install", then "None".

5. One-time configuration used by the later modules:

   | Where in Jenkins | What to add | Needed by |
   | --- | --- | --- |
   | Manage Jenkins, Tools, NodeJS installations | Name `node-22`, install automatically, version 22.x | m4 |
   | Manage Jenkins, Credentials | Username with password, ID `github-token`, your GitHub user and a fine-grained token with Contents read | m4, capstone |
| Manage Jenkins, Credentials | Username with password, ID `staging-db`, user `inventory_staging`, password from `.env` | m4, capstone |
   | Manage Jenkins, Credentials | Username with password, ID `prod-db`, user `inventory_prod`, password from `.env` | capstone |
   | Manage Jenkins, Nodes, Built-In Node | Add the label `docker` | m6, capstone |
   | Manage Jenkins, Nodes, New node | The RHEL VM as an SSH agent with the label `rhel` | m5 |

## Pipelines by module

| Module | File | Job type | What it teaches |
| --- | --- | --- | --- |
| 2 | `pipelines/m2-first-pipeline.Jenkinsfile` | Pipeline, script pasted in | Executors, workspace, environment variables, artifacts |
| 3 | `pipelines/m3-declarative-tour.Jenkinsfile` | Pipeline, script pasted in | options, parameters, environment, when, parallel, retry, input, post |
| 3 | `pipelines/m3-scripted-equivalent.Jenkinsfile` | Pipeline, script pasted in | The same ideas in Scripted Pipeline |
| 4 | `pipelines/m4-from-scm.Jenkinsfile` | Pipeline from SCM | Jenkinsfile in Git, tools, test and coverage reports, credentials |
| 5 | `pipelines/m5-agents.Jenkinsfile` | Pipeline from SCM | agent none, labels, stash and unstash, matrix |
| 6 | `pipelines/m6-containers.Jenkinsfile` | Pipeline from SCM | Docker agents, a PostgreSQL sidecar, Flyway, image build |
| 7 | `Jenkinsfile` | Multibranch Pipeline | The full path from commit to production database |

For "Pipeline from SCM" jobs, point the job at this repository and set
Script Path to the file in the table.

## The capstone pipeline

```
every branch:  Prepare -> [Unit tests | Migration checks | Dependency audit]
               -> Integration tests (throwaway PostgreSQL + Flyway) -> Build image
main only:     Push -> Deploy staging (backup, migrate, run) -> Smoke test
               -> Approval -> Deploy prod (backup, migrate, run) -> Smoke test
```

After a run on `main`:

| Environment | App | Database (from the VM) |
| --- | --- | --- |
| staging | `http://<vm-ip>:8081` | `psql -h localhost -p 5433 -U inventory_staging inventory` |
| prod | `http://<vm-ip>:8082` | `psql -h localhost -p 5434 -U inventory_prod inventory` |

## Exercises to break things on purpose

- Edit `V2__seed_products.sql` on a branch: the migration checks stage fails.
- Add `V4__add_reorder_level.sql` with a new column: watch it flow through
  integration tests, staging and production, and check `/ready` report schema version 4.
  (The integration test expects version 3, so update it in the same commit.)
- Change a unit test to fail: the build turns red, and the test report shows which test failed.
- Drop coverage below 70% by deleting tests: the coverage stage fails.
- Stop `staging-db` (`docker stop staging-db`) and run the pipeline: see which stage fails, and why.
