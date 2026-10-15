# Download server

The Download panel in Video Links needs this small service, because a web page cannot read a video's data from the video site.
It needs Node, `yt-dlp` and `ffmpeg`, so it cannot run on Vercel. Two ways to run it:

- **A free always-on cloud VM (Oracle Cloud)**: the guide below.
- **A home PC with a Cloudflare Tunnel**: the last section.

Use it only for videos you own or have permission to download.

## Easiest: run it on this PC (Windows)
1. Open the `server` folder and double-click **`start-local.bat`**. The first time it installs Node.js if you do not have it, fetches `yt-dlp` and ffmpeg for itself, then starts. Nothing else to install.
2. Leave the window open. In Video Links the **Server** light turns green and **Download** works (the address `http://127.0.0.1:8787` is filled in for you; no token needed). Files arrive named after the video's title.

`yt-dlp` updates itself on every start, so if downloads suddenly fail, close the window and start it again.

This mode listens on your own PC only, and only answers pages on the Rédiger site (and the local dev addresses), so other websites cannot use it. Run the same thing by hand with `npm install && LOCAL_ONLY=1 node server.mjs`; set `ALLOW_ORIGIN` to change which pages may use it.

## Render (free, no credit card)
Render's free web service runs this Docker image for nothing. The trade-offs: it **sleeps after about 15 minutes without use** (the next download waits about a minute for it to wake), it has only about 512 MB of memory and a slice of one CPU (big or 4K videos can be slow or fail), and YouTube may block Render's IP addresses (see the cookies section below).

1. Make an account at <https://render.com> (sign in with GitHub) and let it see the `rediger` repository.
2. **New → Blueprint**, choose the repository and the branch that holds this folder, and press **Apply**. (The file `render.yaml` at the top of the repository sets everything up.)
3. When the service `rediger-dl` is **Live**, open it and copy its address (like `https://rediger-dl.onrender.com`). Add `/health` to the end in your browser; it should say `ok`.
4. On the service's **Environment** tab, reveal and copy the value of **TOKEN** (Render made it for you).
5. Continue at "7. Connect Rédiger for everyone" below, using the Render address and that TOKEN.

## Fly.io (no server to look after)
Fly.io runs the Docker image for you, gives it HTTPS, and can put the machine to sleep when nobody is downloading. It is not free for new accounts: it needs a credit card after a short trial, and this size of machine costs a few dollars a month at most (less with sleeping; check <https://fly.io/pricing>). YouTube may still block Fly's IP addresses; see the cookies section below.

1. Make an account at <https://fly.io> and install the command line tool: <https://fly.io/docs/flyctl/install/> (Windows PowerShell: `iwr https://fly.io/install.ps1 -useb | iex`). Then run `fly auth login`.
2. In a terminal, go into this `server` folder.
3. `fly launch --no-deploy --copy-config` (say **No** to a database, Redis and any other extras; accept a different app name if asked).
4. `fly secrets set TOKEN=$(openssl rand -hex 24)` (on Windows: make any long random string and put it in place of the part after `TOKEN=`). **Save that value.**
5. `fly deploy`. When it finishes, `https://YOUR-APP.fly.dev/health` should say `ok`.
6. Connect the site: continue at "7. Connect Rédiger for everyone" below, using `https://YOUR-APP.fly.dev` as the address.

## Free always-on server on Oracle Cloud ("Always Free")

### 1. Make the account
1. Go to <https://www.oracle.com/cloud/free/> and sign up. Pick your **home region** carefully (it cannot be changed) and choose one close to you.
2. A card is needed only to verify you. Prepaid and some virtual cards are refused. Always Free resources do not charge.

### 2. Create the server (VM)
1. Console → **Compute → Instances → Create instance**.
2. **Image:** Ubuntu 24.04 (or 22.04). **Shape:** Change shape → *Ampere* → `VM.Standard.A1.Flex`, **1 OCPU, 6 GB** (the free allowance allows up to 4 OCPU / 24 GB).
3. Keep *Assign a public IPv4 address* on. Under *Add SSH keys* choose **Generate a key pair** and **download the private key** (keep it safe).
4. Create. If it says **"Out of capacity"**, try again later or pick another availability domain.
5. Copy the instance's **Public IP address**.

### 3. Open the web ports
1. Instance page → click the **Subnet** → **Default Security List** → **Add Ingress Rules**.
2. Source CIDR `0.0.0.0/0`, protocol TCP, destination port `80`. Add a second rule for `443`.

### 4. Log in and set up the VM
On your computer (Mac/Linux; Windows: PowerShell has `ssh` too):

    chmod 600 ~/Downloads/your-key.key
    ssh -i ~/Downloads/your-key.key ubuntu@PUBLIC_IP

On the VM, open its own firewall and install Docker:

    sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
    sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
    sudo apt-get update && sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
    curl -fsSL https://get.docker.com | sudo sh
    sudo usermod -aG docker $USER      # then log out and back in

### 5. A free web address
1. Go to <https://www.duckdns.org>, sign in, and add a name such as `myrediger-dl` (you get `myrediger-dl.duckdns.org`).
2. Set its **current ip** to the VM's public IP and press update.

### 6. Put the server on the VM
Copy this folder from your computer (works even if the repository is private):

    scp -i ~/Downloads/your-key.key -r apps-src/video-links/server ubuntu@PUBLIC_IP:~/dl

On the VM:

    cd ~/dl
    cp .env.example .env
    nano .env          # set TOKEN (a long secret: run  openssl rand -hex 24 ) and DOMAIN (your duckdns name)
    docker compose up -d --build

Test it: open `https://YOUR-NAME.duckdns.org/health`. It should say `ok` (the certificate can take a minute the first time).

### 7. Connect Rédiger for everyone
In the GitHub repository: **Settings → Secrets and variables → Actions**.
1. **Variables** tab → *New repository variable*: name `VIDEO_DL_URL`, value `https://YOUR-NAME.duckdns.org`.
2. **Secrets** tab → *New repository secret*: name `VIDEO_DL_TOKEN`, value the same TOKEN as in the server's `.env`.
3. **Actions → Deploy → Run workflow** (or push any change) to rebuild the site.

From then on Video Links uses that server by default, with nothing to enter. The token is built into the app, which sits behind the site's password, so only people you have let in can use it. (To try the server by hand first, open Video Links → Download → Server and type the address and token.)

### If YouTube says "Sign in to confirm you're not a bot"
Cloud servers are often blocked by YouTube. Give the server cookies from a logged-in browser:
1. Use a **separate YouTube account**, not your main one (automated use can get an account flagged).
2. In your browser, with that account signed in on youtube.com, export cookies with a "cookies.txt" extension, saved as `cookies.txt`.
3. Copy it to the VM: `scp -i KEY cookies.txt ubuntu@PUBLIC_IP:~/dl/data/cookies.txt` (create the `data` folder first), then `docker compose restart dl`.
Cookies expire, so you may have to repeat this now and then. Downloads can still fail; no free host is guaranteed to work with YouTube.

### Keeping it running
- `docker compose logs -f dl` shows what the server is doing. `docker compose up -d --build` after changes.
- yt-dlp updates itself each time the container restarts (`docker compose restart dl`); do this when downloads suddenly start failing.
- Oracle may reclaim free VMs that sit almost idle for a week. Upgrading the account to "Pay As You Go" keeps the free resources free and avoids this.
- The TOKEN is the only lock. Don't share it.

## Home PC with a Cloudflare Tunnel (alternative)
On a PC with Node 20+, `yt-dlp`, `ffmpeg` and `cloudflared` installed (Windows: `winget install OpenJS.NodeJS yt-dlp.yt-dlp Gyan.FFmpeg Cloudflare.cloudflared`):

    .\start.ps1 -Token "your-secret"                         # terminal 1
    cloudflared tunnel --url http://localhost:8787           # terminal 2: prints an https address

Enter that address and the secret in Download → Server. The PC must stay on and awake, and the free address changes whenever the tunnel restarts.
