# Web Reference & Research Notes

Date: 2026-12-25. Chrome research via browse MCP.

## Reference sites named in master plan
- https://noir-demons.vercel.app/#/dive — intended motion/presentation reference (NoirDemons/NDE). Not copied; design language derived from master plan spec.
- https://asterion-builders-nde.vercel.app/ — intended presentation inspiration. Not copied.

(If either is unavailable at build time, continue with the master plan's explicit design system; this note is updated if reviewed.)

## Business research sources used
- Official Google Maps listing: Club T3 GYM | Sector 4 Branch (place ID hex `0x39f42386fa0536b1:0x9b0dd332f5b6f3b1`, ftid), name, category, address, plus code, phone, hours (Mon–Sat 6:00–21:30, Sunday closed), rating 5.0/19 point-in-time, official description snippet, public photo gallery observed.
- Official Instagram profile: https://www.instagram.com/clubt3gym.sec4/ — display name, bio address/phone/tags, 17 posts, linked map. Full post feed behind login wall (not bypassed; no login).
- Google Search snippets of official Instagram posts: opening date 27 October 2026; launch announcements; 90 Days Transformation Challenge post; Diwali offers from third-party posts (unverified).
- Third-party Facebook video by Kumud Ranjan (7 Dec 2026): title "19 Founding Members Offer…" and Google summary reporting 12-month membership at ₹12,000 including one month PT (normally ₹8,000). Not official confirmation.

## Data sources / licences for city and map
- OpenStreetMap via Overpass API — © OpenStreetMap contributors, ODbL 1.0. Attribution shown on website footer and `/contact` map and city overlay.
- No Google Maps 3D tiles, Street View imagery, or extracted/cached Google imagery used for geometry.
- Reference frames in `refs/gym_video/` are from the owner-supplied walkthrough video; selected stills without people or third-party artwork may be used in the site gallery as "stills from supplied walkthrough".

## Supabase (user-authorised, 2026-12-25)
- No Supabase MCP server was present in this session's tool catalog (`list_mcp_resources` showed only `browse`). Created via the logged-in Supabase dashboard in Chrome, in organisation **NoirDemons** only, project **club-t3-gym** (`ijrbzqzovqizqfruxwko`, region eu-west-1, Nano/free). The existing SolveNCERT project was not opened, edited or queried.
- Connection details (pooler + DB password) copied to local `.env.local` only (gitignored); never committed.
