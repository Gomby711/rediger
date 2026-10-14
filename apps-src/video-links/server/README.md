# Download server (runs on your home PC, used from anywhere)

The download buttons in Video Links need this small service, because a web page cannot read a video's data from the video site.
It runs on the home PC where these source files are; your work Mac only opens the website and talks to it over a secure tunnel,
so nothing is installed on the Mac and no router ports are opened.

## One-time setup on the home PC (Windows)
1. Install Node 20+, `yt-dlp` and `ffmpeg` (`winget install OpenJS.NodeJS yt-dlp.yt-dlp Gyan.FFmpeg`).
2. Install Cloudflare's tunnel tool: `winget install Cloudflare.cloudflared`.
3. Make a secret: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` and keep it.

## Each time (home PC stays on and awake)
Open two terminals in `apps-src/video-links/server`:

    # 1: the server
    $env:TOKEN="your-secret"; $env:ALLOW_ORIGIN="https://therediger.vercel.app"; node server.mjs

    # 2: the tunnel; it prints an address like https://random-words.trycloudflare.com
    cloudflared tunnel --url http://localhost:8787

(`start.ps1` does the first one for you.) For an address that never changes, create a free named Cloudflare tunnel on your own
domain instead (`cloudflared tunnel login`, then `cloudflared tunnel create`), and run it as a Windows service so it starts with the PC.

## On the work Mac
Open Video Links, open **Download → Server**, paste the tunnel address and the secret. They are kept in that browser only.
Turn off Windows sleep (Settings → Power) so the PC answers while you're away.

Only download videos you own or have permission to download. The secret is the only lock: don't share it, and stop the tunnel when not in use.
