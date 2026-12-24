# Production branch plan: Escape Room

Goal: give this repo a `production` branch that holds exactly what runs on `https://escaperoom.zetheta.online`, and make the VM deploy from that branch. This plan sorts out branches only. It does not add CI/CD.

State checked on 2026-12-24. Run step 1 again before acting, because branches may have moved.

## Where things stand

| | |
|---|---|
| Running on the VM | `e180415`, checked out as a detached commit in `/opt/games/psychometric-ar-game` on `games-hub` |
| That commit is the tip of | `origin/chore/zetheta-online-hub` |
| `origin/main` | `95c632e` |
| `production` branch | does not exist yet |
| Hub game name | `escaperoom` |

`origin/main` is 1 commit behind the deployed commit and has nothing the deployed commit lacks. So `main` can be fast-forwarded with no merge.

- `origin/staging` is old (last commit 2026-09-22). List it in step 6; do not delete it.

## Branch rule from now on

```
feature/*  ->  main  ->  production  ->  deployed
```

- `main` holds finished, tested work.
- `production` holds exactly what is deployed. Whatever is pushed or merged to `production` gets deployed.
- `production` only moves forward by merging `main` into it (fast-forward where possible).
- Nothing is committed directly on `production`, so `production` is never ahead of `main`.
- Deploys are still started by hand for now. CI/CD comes after this plan is finished in every repo.

## Rules

1. **No AI attribution in commits or pull requests.** No `Co-Authored-By` line, no "Generated with" line.
2. **Never force-push** `production` or `main`, and never rewrite their history.
3. **Do not delete any branch.** List candidates for the owner (step 6).
4. **Push only with the owner's go-ahead.** Every push to `production` is a deploy request.
5. **Do not touch the VM.** The deployment session owns the hub scripts and the redeploy.
6. **No secrets in git.** Env files stay on the VM; never print or commit their values.

## Steps for the game agent

### 1. Confirm the starting point

```bash
git fetch origin --prune
git rev-parse --short origin/chore/zetheta-online-hub   # expect e180415
git rev-parse --short origin/main
git ls-remote --heads origin production      # expect no output
```

If `origin/chore/zetheta-online-hub` is no longer `e180415`, stop and tell the owner: the VM still runs `e180415`, and `production` must start from the commit that is running.

### 2. Create `production` at the running commit

```bash
git branch production e180415
git push origin production
```

This changes no code and needs no redeploy. It only gives the running commit a permanent name.

### 3. Bring `main` level with `production`

```bash
git checkout main
git merge --ff-only production
git push origin main
```

If `--ff-only` refuses, someone has pushed to `main` since this plan was written. Stop and follow the merge procedure below instead of forcing it:

1. Branch `merge/main-into-production` from `production` and merge `origin/main` into it.
2. Run the checks: `npm run build` in the repo root and `scratch/run_all_tests.sh` (11 suites, needs the local test containers; there is no lint).
3. Open a pull request into `production` and wait for the owner, because merging it is a deploy.

### 4. Protect the branch (owner, in GitHub settings)

Ask the owner to add a rule for `production`: no force pushes, no deletion, changes through pull requests. Leave `main` as the default branch.

### 5. Update this repo's docs

State the branch rule above wherever the repo describes deploying (`CONTEXT.md`, `CLAUDE.md`, `AGENTS.md`, deploy runbooks, `README`). Replace any instruction that says to deploy from `chore/zetheta-online-hub` or `main` with `production`. Commit this on `main` through the normal flow, together with this file.

### 6. Report old branches

```bash
git branch -r --merged origin/production | grep -v -E 'origin/(HEAD|main|production)$'
git branch -r --no-merged origin/production
```

Give the owner both lists. `chore/zetheta-online-hub` will be in the first list and can be retired once the owner agrees. Do not delete anything.

## Steps for the deployment session (not the game agent)

These happen on `games-hub` after step 2 is pushed. They are listed so the game agent knows what to expect.

1. The hub's deploy script changes its default from `origin/main` to `origin/production`, and `/opt/games/psychometric-ar-game` is switched from a detached commit to a real `production` branch that follows `origin/production`.
2. `escaperoom` is redeployed from `production`. Right after step 2 this is the same commit, so nothing changes for players.
3. The smoke checks are run against the live address.

## Done when

- [ ] `origin/production` exists and the VM's checkout of `psychometric-ar-game` is on branch `production` at the same commit.
- [x] `origin/main` contains everything on `origin/production`.
- [ ] The live game passes its smoke checks after a redeploy from `production`.
- [x] The repo's docs name `production` as the deploy branch.
- [ ] The owner has the list of old branches.
- [ ] `production` is protected in GitHub.
