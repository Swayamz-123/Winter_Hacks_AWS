# Quick Start Guide (For Teammates)

This guide walks you through running the project with **Docker**—even if you have never used Docker before. You do **not** need to install Node.js or manage dependencies manually to run the app.

---

## 1. One-Time Setup

1. **Install Docker Desktop**:
   - Windows / macOS: Download and install [Docker Desktop](https://www.docker.com/products/docker-desktop/).
   - On Windows, if asked during installation, keep **WSL 2** enabled.
2. **Open Docker Desktop**:
   - Launch the **Docker Desktop** app and wait until the status at the bottom-left shows **Engine running** (green).
   - Docker Desktop must be running whenever you start the project.
3. **Clone the repository** (if you haven't already) and open a terminal inside the project folder (`winter_hacks_amazon/`).

---

## 2. Start the Project

Run this single command from the root `winter_hacks_amazon/` folder:

```powershell
docker compose up --build -d
```

What this does:
- Builds the `backend` and `frontend` containers (first time takes 1–3 minutes; later starts take a few seconds).
- Starts both servers in the background (`-d`).

> **Tip:** Next time you start the project (when `package.json` or `Dockerfile` hasn't changed), you can just run:
> ```powershell
> docker compose up -d
> ```

---

## 3. Open the App & Verify It Works

1. Check that both containers are running:

```powershell
docker compose ps
```

You should see both `winter_hacks_amazon-backend-1` and `winter_hacks_amazon-frontend-1` with status `Up`.

2. Open these URLs in your browser:
   - **Frontend (React App):** http://localhost:5173
   - **Backend Health Check:** http://localhost:3000/api/v1/health

On the frontend homepage, the **Backend Health Check** card should display **`Status: healthy`**.

---

## 4. Coding with Hot Reload

While the containers are running:
- Edit files inside `frontend/src/` → the browser updates automatically.
- Edit files inside `backend/src/` → the backend restarts automatically.

You do **not** need to restart Docker after editing code.

---

## 5. Useful Everyday Commands

| Action | Command |
| :--- | :--- |
| View live logs (both services) | `docker compose logs -f` |
| View logs for one service | `docker compose logs -f backend` (or `frontend`) |
| Stop the project | `docker compose down` |
| Restart after installing new npm packages | `docker compose up --build -d` |
| Run backend tests inside Docker | `docker compose exec backend npm test` |
| Check backend TypeScript types | `docker compose exec backend npm run typecheck` |

---

## 6. Installing a New Package Later

If you add a new npm package to `frontend/package.json` or `backend/package.json` (for example with `npm install <pkg>` inside `frontend/` or `backend/`), rebuild the containers so Docker picks up the updated `package-lock.json`:

```powershell
docker compose up --build -d
```

If dependencies ever get out of sync inside Docker volumes, do a clean reset:

```powershell
docker compose down -v
docker compose up --build -d
```

---

## 7. Common Issues & Quick Fixes

- **Error connecting to Docker daemon / pipe not found / 502 error**
  - Make sure **Docker Desktop** is open and says **Engine running**. If it got stuck, click the whale icon in your system tray → **Restart Docker Desktop**, wait ~30 seconds, and try again.
- **Port `3000` or `5173` is already in use**
  - Close any other local dev server running on port `3000` or `5173`, then run `docker compose up -d` again.
- **Frontend says "Unable to reach backend"**
  - Check `docker compose ps` and `docker compose logs backend` to make sure the backend container is `Up` on port `3000`.
