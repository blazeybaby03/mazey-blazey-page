# Mazey Blazey link page

The link-in-bio page for Mazey Blazey (EMB Studio).

**Live page:** https://blazeybaby03.github.io/mazey-blazey-page/

## How changes go live

This project is the master copy of the page. The folder on Em's computer is a backup.

1. **Draft.** Every change (a new song, new colours, a new link) starts on a side copy
   and is opened as a *pull request*, a proposed change you can look over.
2. **Safety check.** GitHub automatically checks the draft. It confirms every picture
   and song clip is there and small enough for phones, and lists any outside links that
   didn't answer. A green tick means it passed. A red cross means something needs fixing.
3. **Preview.** Claude shares a preview of the draft in the project thread.
4. **Go live.** When you're happy, press **Merge** on the pull request. GitHub Pages
   updates the live page within a minute or two. Nothing reaches the live page without
   that press.

To undo a change that went live, open the merged pull request and press **Revert**.

## What's where

| Folder / file | What it holds |
| --- | --- |
| `index.html` | The page itself, including the song list for the player |
| `img/` | Photos, song covers and the PayPal logo |
| `audio/` | Full songs for the latest release, 30 second previews for the rest (MP3) |
| `scripts/check_site.py` | The safety check |
| `.github/workflows/` | Tells GitHub when to run the safety check |

## Size limits

Pictures up to 400 KB, songs up to 7 MB, page up to 200 KB.
Change them at the top of `scripts/check_site.py`.

## Ideas to automate later

- Add a new song from its full audio file: the clip, cover and player entry get made as a draft.
- A weekly check that the Suno, SoundCloud, Bandcamp, X and PayPal links still work.
