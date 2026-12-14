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
* **Along a trip** — From (blank = your location) and To; plans the driving route and searches
  the set distance either side of it, listing the places in order along the way with the mile
  where they come up.
* **Settings** — topics to look for, search distance around a place, distance either side of a
  route, miles or kilometres.

Data: OpenStreetMap contributors (Overpass, Nominatim, Photon), routes by OSRM, maps by Esri.
No keys or accounts needed; nothing personal is sent.

Local test: `python -m http.server --directory Z:/Claude/Tim-Travels 8491`

Copyright (c) 2026 N. Tesla, Inc. All rights reserved. See LICENSE.

## User's manual

[Tims Travels Users Manual.pdf](Tims%20Travels%20Users%20Manual.pdf) (and [.docx](Tims%20Travels%20Users%20Manual.docx)) is linked from Settings › About and kept for offline use.
To rebuild it, serve this folder on port 8491 (`python -m http.server --directory . 8491`), then:

    python tools/shoot.py        # screenshots into tools/screens (live searches; re-run a scene by name if a server was busy)
    python tools/make_guide.py   # writes the .docx, and the .pdf through LibreOffice

Needs python-docx and Pillow.
