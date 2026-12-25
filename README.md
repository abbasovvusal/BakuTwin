# BakuTwin

A digital twin of Baku and Absheron traffic: simulate congestion, signal timing, bus and micromobility lanes, and test changes before they reach the streets.

BakuTwin runs in the browser with no build step. Every vehicle is simulated individually on the real road network. The interface is in Azerbaijani.

## Run locally

The app loads its data with `fetch`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## What you can do

- Pick a date and time and see modelled congestion across the Absheron peninsula.
- Tap a road to change its signal timing, close it, or place an incident, then estimate the effect over the next 10 minutes.
- Build a green wave along an avenue: pick the street, direction, speed and cycle, or let the app search for the best speed.
- Optimise signal timings for the worst 10 or 30 junctions, or the whole city. It starts from Webster's formula and keeps only changes that reduce delay in simulation.
- See the signalised junctions that lose the most time, ranked live.
- Switch between the current state, the scenario and a difference map. Both sides are simulated from the same moment with the same vehicles.
- Change travel demand, the share of drivers who avoid jams, and the overall signal cycle, or turn on adaptive signals.
- Show bus lanes, micromobility lanes and the published NIIM jam lists on the map.

## Layout

| Path | Contents |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Page, map rendering and controls |
| `sim.js` | Simulation engine: Intelligent Driver Model, time-based routing |
| `data/` | Road network, signals, zones, calibration, lanes, jam lists and saved starting states |
| `tools/` | Scripts that prepare, calibrate and validate the data |

## Rebuilding the data

You don't need this to run the app. The order is `fetch.py`, `prep.py`, `cal.js`, `fit2.py`, `val.py`. `osm.py` and `lanes2.py` update the lanes, and `jams.py` builds `data/jams.json` from `tools/jam_input.json`.

Several scripts still use working paths from the original setup (`/tmp/osm2`, `/tmp/work/site2`, `site2/`), and `fetch.py` expects an HTTPS proxy. Adjust these before running them. Running `prep.py` again can reorder road edges, so the saved states (`morning`, `day`, `evening`, `night`) must then be regenerated too.

## Accuracy

This is a model, not live traffic data. Total trips, the hourly profile, lane counts, signal timings and some population figures are assumptions. Street speeds are calibrated to published NIIM figures. Real signal timings for Baku are not published, so the "current state" assumes a 90-second cycle with uncoordinated signals; use scenario percentages to compare scenarios, not as real-world savings. The app's "Model necə işləyir" section describes the method and its limits.

## Data sources

- Roads, signals and lanes: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License, partly via [Overture Maps](https://overturemaps.org)
- Street speeds and jam lists: NIIM, as published in Azerbaijani news media
- Bus and micromobility lanes: OpenStreetMap, AYNA announcements and news reports
- District population: [citypopulation.de](https://www.citypopulation.de/en/azerbaijan/admin/01__bak%C4%B1/)
