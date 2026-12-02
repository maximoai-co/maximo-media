# Remotion B-Roll & Score Example

This example shows how to lock open-licence video b-roll and a background score with `maximo-media.json`, pull the verified files into `public/media/`, render a 1080p Remotion composition, and keep `CREDITS.md` in sync.

## Run

```bash
# 1. Search and lock a 1080p video clip + WAV music track (replace IDs with live picks)
npx @maximoai/media search "orbital earth" --type video --orientation landscape --limit 5
npx @maximoai/media search "ambient synth" --type music --limit 5
npx @maximoai/media add <video_id> --size 1080p -o public/media
npx @maximoai/media add <music_id> --size wav -o public/media

# 2. Pull verified assets & build CREDITS.md
npx @maximoai/media pull
npx @maximoai/media credits --format md > CREDITS.md
```
