# Waywise: طريق يناسب احتياجك، لا الأسرع فقط

**For a judge, in one paragraph.** Waywise is a walking route map that picks the way by what a person needs (no stairs, lit streets, tactile paving, a child in tow), in Arabic and English, from OpenStreetMap data. It is for people who cannot take the fastest route for granted. Two demo pairs worth opening, from the Examples row on the map panel: "Berkeley · wheelchair" and "Riyadh · night". The sentence to read is the one under the two route cards, which says what the chosen route gained over the fastest, computed from the difference between them. The interface switches between Arabic and English with the two-label pill at the top of every page, العربية | English, where the highlighted label is the language you are reading.

A route map for accessibility needs, in Arabic (RTL) and English. Four tabs: الخريطة، الطريق، ساهم، عن المشروع.
Three demo areas, each requested as a rectangular box holding more mapped geometry than that box (Alexandria and Al Olaya about 600 m across; Berkeley 1,050 × 750 m), all from OpenStreetMap: downtown Berkeley (California, USA), downtown Alexandria (Egypt) and Al Olaya in Riyadh (Saudi Arabia). The area picker sits at the top of the map panel.

## Run it
Open `index.html` in a browser. No build step, no server, no packages.

## Files
| File | What it holds |
|---|---|
| index.html | Page shell. Loads the files below. |
| css/styles.css | The visual design (colours, layout, night and high-contrast themes). |
| js/app.js | The interface: tabs, drawer, map drawing, planner, route page, contribute form, about page, the interface text in both languages. |
| js/routing.js | The four personas, street cost per persona, shortest-path search, safe/medium/danger/unknown status. |
| js/graph.js | Decodes the data, builds the street graph (3 m snap), computes every coverage number shown. |
| data/areas.js | The area list: id, data file and the labels the picker needs. Small, always loaded. |
| data/berkeley.js, data/alexandria.js, data/riyadh.js | One file per area: its ways, buildings and green space, bbox, demo start/end and persona pairs. Format note at the top of each file. Loaded only when that area is selected. |
| assets/ | Logos, the favicon, and waywise-og.png (the 1200×630 share image built from the logo). |
| LICENSE-fonts.txt, LICENSE-data.txt | The font licence (IBM Plex, SIL Open Font License 1.1) and the map-data licence (OpenStreetMap, ODbL 1.0). |

## Numbers (all computed from each area's data file when the page loads)
| | Berkeley | Alexandria | Riyadh (Al Olaya) |
|---|---|---|---|
| nominal query bbox (S, W, N, E) | 37.8675, -122.2690, 37.8729, -122.2625 | 31.1985, 29.8995, 31.2039, 29.9060 | 24.7090, 46.6700, 24.7144, 46.6765 |
| decoded geometry extent (S, W, N, E) | 37.86672, -122.27073, 37.87360, -122.25887 | 31.19852, 29.89951, 31.20384, 29.90591 | 24.70900, 46.67006, 24.71440, 46.67649 |
| OSM data timestamp | 2026-12-05 | 2026-12-01 | 2026-12-01 |
| street segments kept / returned by Overpass | 491 / 537 | 98 / 161 | 105 / 146 |
| named street segments | 194 | 76 | 37 |
| street segments with stairs | 33 | 5 | 1 |
| wheelchair tagged yes / no | 2 / 1 | 0 / 0 | 0 / 0 |
| tactile paving tagged yes / no | 0 / 13 | 0 / 0 | 0 / 0 |
| incline | 28 | 5 | 0 |
| lighting lit / unlit / unknown | 101 / 3 / 387 | 30 / 0 / 68 | 12 / 0 / 93 |
| surface | 381 | 20 | 25 |
| buildings / green polygons (drawing only) | 129 / 50 | 87 / 8 | 109 / 0 |
| largest connected component of nodes | 1437 of 1479 (97.2%) | 316 of 334 (94.6%) | 335 of 354 (94.6%) |

Kept street segments are fewer than returned ones because unnamed service roads are dropped, and the decoded geometry extends slightly outside the nominal query box (both extents are in the table; the page shows the decoded one). Berkeley headline: 3 of 491 street segments carry a wheelchair tag, 2 tagged as suitable and 1 as not; the other 488 carry none. In the other two areas no way carries one, which is itself the finding: these areas are mapped for cars, not for access.

Al Olaya is a dense commercial district with wide roads, not a campus. Its data has almost no accessibility tags, so most ways show as "unknown" and persona routes differ from the fastest only a little.

## Technical note: connectivity (Berkeley figures; the other areas are in the table, not shown in the interface)
OSM footways often cross streets without a shared node, so way endpoints within 3 m of another way's vertex are joined (`SNAP_M` in js/graph.js).
- Without snapping: the largest connected component is 1441 of 1487 nodes (96.9%).
- With the 3 m snap the graph has 1479 nodes and the largest component has 1437 (97.2%). Snap distances of 6 m and 10 m would join more, but we use 3 m to avoid false links.
Routes between two streets in different small components return "no route found".

## Loading
Areas load lazily and stay cached: `data/areas.js` lists them and each data file is added as a classic `<script>` the first time its area is selected, so the first paint carries about a third of the data and an area already visited is not fetched again. It is a script tag rather than `fetch` on purpose: `fetch` and XHR are blocked on `file://`, and the app has to run by double-clicking `index.html` with no server. Checked in Chrome from `file://` with no flags.

## What a route shows
- The fastest route and the route chosen for the persona, in minutes and metres, then one sentence saying what the chosen route gained, computed from the real difference between the two routes (stairs, unlit segments, tactile paving, rough surface, unknown segments). It is not a fixed claim: when the two routes tie on a fact, that fact is left out.
- Every step carries the state of that street as small chips: lit / unlit / unknown lighting, surface, slope, tactile paving, and stairs. A warning mark appears only when the segment is bad, or unknown, for the chosen persona.
- Listen reads the same facts aloud, so the spoken route says "lighting unknown" instead of leaving it out.
- When the device has no speech voice, has voices but none in the interface language, or the voice never starts, Listen says so on the page and in the live region, shows how to add a voice on Linux, Windows, Mac, iPhone and Android when the browser does support speech but has no usable voice, and points to the written steps. A voice that appears late clears the message.

## How routes are chosen
Each persona gives every street segment a cost multiplier (for example stairs are impossible for the wheelchair and child personas; unknown tags cost more, never less, so missing data is not treated as safe). The "fastest" route ignores the multipliers. Minutes are length / 78 m per minute, rounded up.
Start and end are chosen from a list of streets, junctions (where two named streets meet) and unnamed ways described by their type and nearest named street. For a street, start is the first point of its first way and end is the last point of it.

Each area file also holds three demo pairs per persona (`demo.pairs`). Until the visitor picks a start and an end by hand (from the lists, by tapping the map, or from a shared link), changing the persona loads that persona's first pair, and so does loading an area, so the route on screen is not the same short walk for every persona. A pair the visitor chose is never overwritten. The first pair in each persona's list is chosen so that persona's route really does win on something the page can name. When a pair still gives the same route as the fastest, the page says so instead of inventing a difference.

## Data
Street, building and green-space data: OpenStreetMap contributors, ODbL. Each area file carries its bbox and timestamp in its header comment. Berkeley was fetched on 2026-12-05 (streets via overpass.private.coffee, buildings and green space via the maps.mail.ru instance). Alexandria and Riyadh were fetched on 2026-12-05 from overpass.openstreetmap.fr (data timestamp 2026-12-01). Buildings and green space are used only to draw the map, never for routing. Arabic street names come from `name:ar` (or the Arabic `name`) and are stored in `namesAr`; English names come from `name:en`.

## Adding an area
Drop a new `data/<id>.js` that pushes one record to `window.WW_AREAS` (same fields as the existing files: id, name, short, place, bbox, osmBase, nameLang, rawTotal, namesAr, demo, osm, areas), then add one line for it to `data/areas.js` (id, file, name, short, place). No other code changes: the picker, the About numbers, the place lists, the routing and the loader all read those two files.

## Contributing without a server
A saved contribution can be copied as plain text, with a confirmation on the card, so it can be pasted into an OpenStreetMap note or sent to someone by hand. Nothing is sent anywhere on its own: there is no backend, and the copy says the note is unreviewed.

## Not done yet
Not tested with real screen readers or with people who use these routes. Contributions are saved on the device only.
The 5-second voice note stays on the device: the audio itself is not included in the copied text, and nothing is sent anywhere.

Switching language rebuilds the whole page, map included: about 1.3 s on the map tab at 6x CPU throttling, against 0.17 s on a tab without the map. Doing it cheaper means restructuring the render, so it is left as it is.

The chosen route can be substantially longer than the fastest when the weighted cost is only slightly lower: the persona optimum is followed to the end, so a pair can come out at about twice the fastest time for a few percent of score (Riyadh night pair 1 is 2.01x, six minutes longer, for a 3.6% score gain; Alexandria night pair 1 is 2.06x). The curated demo pairs are not affected.

A closed way, such as a plaza loop, is offered as two places, its first end and its second end, but the two are the same point on the map: choosing both gives "the start and the end are the same place". The way itself is walkable and now keeps all of its segments.

## Language and transitions
- The first visit follows the browser's language: Arabic if it starts with `ar`, English otherwise. The العربية | English pill in the top bar then flips the whole interface between Arabic (RTL) and English (LTR), the highlighted label being the current language, and that choice is saved on the device.
- All English text lives in js/app.js: the `EN` table (fixed strings), the `personas` entries, and `L(arabic, english)` calls (sentences with numbers).
- Page changes and language changes use the View Transitions API (css at the end of css/styles.css). With reduced motion, or in a browser without the API, the change is instant.
- Day/night and high-contrast are an attribute change on the page, not a page rebuild and not a transition: the colours and the two controls change at once, and the map is not redrawn.

## Credits

Waywise is owned, designed and developed by Mina Hany, its founder and developer. The idea, the scope, the routing and accessibility decisions, the wording of the interface, and the direction of every iteration are his.

Development was carried out with the help of AI assistants, which drafted code, checked figures and ran reviews under his direction; every change was requested by him, reviewed by him and accepted by him before it shipped.

Street data is by OpenStreetMap contributors under ODbL, and the bundled typefaces are IBM Plex under the SIL Open Font License 1.1; the licence files are listed in Files above.
