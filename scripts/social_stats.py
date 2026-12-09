#!/usr/bin/env python3
"""Daily social numbers robot for Mazey Blazey.

Reads the public numbers on Em's Suno and SoundCloud profiles and sends them to
PostHog as a "social_stats" event, so the Mazey Blazey Page Stats dashboard can
chart them. Only public profile numbers are read. Nothing is posted anywhere else.

X (blocks robots) and Bandcamp (keeps numbers private) are logged by hand on the
dashboard instead.

Usage: python3 scripts/social_stats.py [--dry-run]
"""
import datetime
import json
import re
import sys
import urllib.request

SUNO_HANDLE = "mazey_blazey"
SOUNDCLOUD_USER = "emma-mazey-blazey"

# PostHog project key: the same public key the link page uses. It can only send
# events in, not read anything out.
POSTHOG_KEY = "phc_xLHBgkw2AoZAasc3LyqGoLrfGXDpWseTcUFjc2WM7hTP"
POSTHOG_URL = "https://eu.i.posthog.com/batch/"

UA = {"User-Agent": "Mozilla/5.0 (compatible; MazeyBlazeyStats/1.0; +https://blazeybaby03.github.io/mazey-blazey-page/)"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def whole(v):
    return int(v) if isinstance(v, (int, float)) and v >= 0 else None


def suno():
    data = json.loads(get(f"https://studio-api.prod.suno.com/api/profiles/{SUNO_HANDLE}?page=1&playlists_sort_by=created_at&clips_sort_by=created_at"))
    stats = data.get("stats") or {}
    clips = data.get("clips") or []
    row = {
        "followers": whole(stats.get("followers_count")),
        "plays": whole(stats.get("play_count__sum")),
        "likes": whole(stats.get("upvote_count__sum")),
        "comments": sum(whole(c.get("comment_count")) or 0 for c in clips) if clips else None,
        "songs": whole(data.get("num_total_clips")),
    }
    if row["followers"] is None and row["plays"] is None:
        raise ValueError("Suno's answer had no follower or play numbers")
    return row


def soundcloud():
    html = get(f"https://soundcloud.com/{SOUNDCLOUD_USER}")
    m = re.search(r"window\.__sc_hydration\s*=\s*(\[.*?\]);</script>", html, re.S)
    if not m:
        raise ValueError("couldn't find the profile numbers on the SoundCloud page")
    user = next((x.get("data") or {} for x in json.loads(m.group(1)) if x.get("hydratable") == "user"), {})
    row = {
        "followers": whole(user.get("followers_count")),
        "songs": whole(user.get("track_count")),
    }
    if row["followers"] is None:
        raise ValueError("the SoundCloud page had no follower number")
    return row


def main():
    dry = "--dry-run" in sys.argv
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    events, problems = [], []
    for platform, fn in (("Suno", suno), ("SoundCloud", soundcloud)):
        try:
            row = fn()
            print(f"{platform}: " + ", ".join(f"{k} {v}" for k, v in row.items() if v is not None))
            props = {"platform": platform, "$process_person_profile": False, **{k: v for k, v in row.items() if v is not None}}
            events.append({"event": "social_stats", "distinct_id": "social-stats-robot", "timestamp": now, "properties": props})
        except Exception as e:  # keep going so one broken site doesn't stop the other
            problems.append(f"{platform}: {e}")

    if events and not dry:
        body = json.dumps({"api_key": POSTHOG_KEY, "batch": events}).encode()
        req = urllib.request.Request(POSTHOG_URL, data=body, headers={**UA, "Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            print(f"Sent {len(events)} update(s) to PostHog ({r.status}).")
    elif dry:
        print("Dry run: nothing sent.")

    for p in problems:
        print("PROBLEM:", p)
    if problems:
        print("\nSome numbers couldn't be read. The site may have changed its page; ask Claude to fix the robot.")
        sys.exit(1)


if __name__ == "__main__":
    main()
