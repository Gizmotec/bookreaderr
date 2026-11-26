# Bookreaderr

One self-hosted app to **discover**, **download** and **listen to** audiobooks.
Think Sonarr + Prowlarr client + Audiobookshelf player, in one place.

- **Discover**: best sellers, new releases and genres, with covers, narrators, series and ratings (Audible catalog, no account needed).
- **Download**: search all your indexers through **Prowlarr**, then download with the **built-in torrent engine** or your **qBittorrent**. Finished books go into your library by themselves (`Author/Series/Book`).
- **Wanted list**: press "Want" and Bookreaderr keeps checking your indexers, then grabs the book when it shows up.
- **Listen**: a full player with chapters, speed, sleep timer, bookmarks, resume where you stopped, lock-screen controls. Works on phones (add it to your home screen).

## Run it with Docker (recommended)

```bash
docker compose up -d --build
```

Then get the setup link from the log:

```bash
docker logs bookreaderr
```

Open that link. Change `localhost` to your server's IP if you open it from another device.

Folders (change them in `docker-compose.yml`):

| In the container | What it holds |
| --- | --- |
| `/audiobooks` | Your library. Point it at an existing audiobook folder if you have one. |
| `/downloads` | Torrents that are downloading or seeding. |
| `/config` | Settings, listening progress, cached covers. |


## Run it without Docker

Needs Node.js 20+ (and `ffmpeg` for best chapter support).

```bash
cd web && npm install && npm run build
cd ../server && npm install && npm start
```

Data goes into `./data/` next to the project. Change it with `LIBRARY_DIR`, `DOWNLOADS_DIR` and `DATA_DIR`.

## First setup (2 minutes)

On the first start, the server prints a one-time setup link in its log. Only a person with this link can create the admin account. A restart makes a new link.

The setup link opens a wizard:

1. **Your account**: pick a name and password. You become the admin.
2. **Prowlarr** (recommended): the URL (for example `http://prowlarr:9696`) and the API key (Prowlarr → Settings → General). Press **Test connection**. You can skip this.
3. **Download client**: keep **Built-in**, or pick **qBittorrent** and fill in its URL and login.
4. **Library & discovery**: pick your store region.
5. **People** (optional): make invite links for your family or friends.

You can change all of this later in **Settings**.

## People

- **Admin**: everything, including settings, people and deleting books from the server.
- **Member**: discover, request books, listen, see their own downloads.
- Each person has their own library, progress and bookmarks. Books are stored only once on disk.
- A book you request goes into your library. Books other people have are under **Your Library → More on this server**. Press **+** on a book to add it to yours.
- Invite links work one time, for 7 days. You can also add a person with a name and password in **Settings → People**.
- Forgot a password? An admin can set a new one in **Settings → People**.

### qBittorrent and Docker paths

Bookreaderr must be able to read the files qBittorrent downloads.
Mount the same downloads folder into both containers.
If the path is different in each container, fill in **Remote path mapping** in Settings
(for example qBit sees `/data/torrents`, Bookreaderr sees `/downloads`).

### Faster built-in downloads

Forward port `6881` (TCP and UDP) on your router to the server.

## How a book gets into your library

1. You press **Get it** (best match) or **Choose release** (pick one yourself).
2. The torrent downloads. You see speed, peers and time left in **Activity**.
3. When it is done, Bookreaderr hard-links (or copies) the audio files into `/audiobooks/Author/Title`, saves the cover and book info, and scans the library.
4. It keeps seeding until the ratio you set, then stops.

Already have audiobooks? Put them in the library folder as `Author/Title/files…` and press **Scan folder** in Library.

## Keyboard

- `/` search
- `Space` play / pause
- `Esc` close the full player

## Notes

- Only download books you have the right to download. Bookreaderr is a tool, like the other *arr apps. Public domain books (for example LibriVox) are a good place to start.
- Usenet releases are not supported yet. Only torrents.
