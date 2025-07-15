# Deploy Hover Highway to Vercel

This puts the game online from your own computer. You don't need GitHub.

You need:

- [Node.js](https://nodejs.org)
- A free account at [vercel.com](https://vercel.com)

## 1. Open the game folder

In PowerShell:

```powershell
cd D:\GitHub\hover-highway\hover-highway
```

If the project is somewhere else on your computer, use that path. The folder must be the one that contains `index.html`.

## 2. Log in

```powershell
npx vercel login
```

If it asks to install the `vercel` package, type `y`. Then finish logging in through your browser.

## 3. Deploy

```powershell
npx vercel --prod
```

Answer the questions like this. The wording can change between versions.

| Question | Answer |
|---|---|
| Set up and deploy this folder? | `y` |
| Which scope? | Your own account |
| Link to an existing project? | `n` |
| Project name? | `hover-highway` |
| Which directory is your code in? | Press Enter (`./`) |
| Change the build or project settings? | `n` |

If it asks for a framework, choose **Other**. There is no build command.

## 4. Check the link

Open the address it prints, such as `https://hover-highway.vercel.app`. The name may have extra letters if it is already taken.

Try it in a private window to make sure other people can open it without logging in.

## Update the game later

Run this again from the same folder:

```powershell
npx vercel --prod
```

## Fix common problems

| Problem | Fix |
|---|---|
| "Running scripts is disabled on this system" | Use `npx.cmd` instead of `npx` |
| The page shows 404 | The outer `hover-highway` folder was deployed instead of the inner one. Go back to step 1, or set **Root Directory** to `hover-highway` in the project settings on Vercel |
| Visitors see a Vercel login page | Share the short production address. If it still happens, check **Settings > Deployment Protection** |
| "Git author must have access to the team" | The Git commits belong to someone outside your Vercel account. Copy the inner `hover-highway` folder (the one with `index.html`) to a place outside the Git repo, such as your Desktop, and deploy from there |
| The old version still shows | Reload with Ctrl + Shift + R |

## Good to know

- The site is public, including `README.md`, this file and the `tests` folder.
- Vercel adds a `.vercel` folder that links this folder to your project. Keep it on your computer, but don't commit it to Git.

## Take it offline

On vercel.com, open the project, then go to **Settings** and choose **Delete Project** at the bottom. This removes the site, not the files on your computer.
