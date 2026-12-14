# Tim's Travels

Find the kinds of places you like — historic sites, breweries, monuments, national and state
parks, museums, lighthouses, wineries and more — around where you are, around any place you
choose, or along the driving route of a trip.

One web app (PWA) for iPhone, Android, Windows and Mac: open it in the browser and use
"Add to Home Screen" (iPhone/Android) or "Install" (Chrome/Edge on a PC or Mac).

**Open the app:** https://jlblan2.github.io/tims-travels/ ·
**User's manual:** [PDF](https://jlblan2.github.io/tims-travels/Tims%20Travels%20Users%20Manual.pdf) ·
[Word](Tims%20Travels%20Users%20Manual.docx)

* **Near a place** — your location, an address, or a latitude/longitude; searches within the
  distance set in Settings.
* **Along a trip** — From (blank = your location), optional stops along the way (up to 10, typed
  or added from the map), and To; plans the driving route and searches
  the set distance either side of it, listing the places in order along the way with the mile
  where they come up. Drag the 🔎 marker along the route (or tap the route) to look around one
  spot of the trip, out to the "around a place" distance.
  **🚗 Track** follows your GPS along the trip and keeps only the places at or ahead of you; a new
  search while tracking looks only from where you are onward.
* **Settings** — topics to look for, search distance around a place, distance either side of a
  route, miles or kilometres.
* **Edit topics** (Settings) — the topics live in an on-device database (IndexedDB `tims-topics`,
  seeded from the built-ins in `js/topics.js`): add your own from a catalog of ~100 kinds of place
  (`js/catalog.js`) or any OpenStreetMap tag, with an optional "name contains"; change, reorder,
  delete, or restore the built-ins; try a topic around the map centre before saving.
* **Places visited** (📒) — a diary in a second database (IndexedDB `tims-visits`): place, date,
  time, type of place, comments, address and position; logged from a place's details, a tap on the
  map, or by hand. **Archive** saves all or a date range as a spreadsheet (.csv) or a backup (.json,
  visits + topics) to a Windows PC, Mac or Linux computer (Save dialog in Chrome/Edge, Downloads
  elsewhere, the share sheet on phones), optionally removing them from the device; **Restore** merges
  a .json backup back in.

Data: OpenStreetMap contributors (Overpass, Nominatim, Photon), routes by OSRM, maps by Esri.
No keys or accounts needed; nothing personal is sent. Topics and visits stay on the device.

Local test: `python -m http.server --directory Z:/Claude/Tim-Travels 8491`

Copyright (c) 2026 N. Tesla, Inc. All rights reserved. See LICENSE.

## User's manual

[Tims Travels Users Manual.pdf](Tims%20Travels%20Users%20Manual.pdf) (and [.docx](Tims%20Travels%20Users%20Manual.docx)) is linked from Settings › About and kept for offline use.
To rebuild it, serve this folder on port 8491 (`python -m http.server --directory . 8491`), then:

    python tools/shoot.py        # screenshots into tools/screens (live searches; re-run a scene by name if a server was busy)
    python tools/make_guide.py   # writes the .docx, and the .pdf through LibreOffice

Needs python-docx and Pillow.
