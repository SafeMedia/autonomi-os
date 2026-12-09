# animals.sqlite

A made-up SQLite database about animals, for trying DBViewer, built by `yarn build:animals-db` (`scripts/buildAnimalsDb.js`, seeded: the same rows, and with the same SQLite the same bytes, each time). Everything is invented: no real zoos, keepers or people; the species' facts are rounded common knowledge.

| Table      | Rows  | What it holds                                                                                                  |
| ---------- | ----- | -------------------------------------------------------------------------------------------------------------- |
| habitats   | 10    | name, description, region, average temperature                                                                 |
| species    | 30    | common and scientific name, class, diet, conservation status, lifespan, weight, habitat, a JSON `facts` column |
| zoos       | 5     | name, city, country, founded, area                                                                             |
| keepers    | 40    | name, zoo, hire date, speciality (some NULL)                                                                   |
| animals    | 400   | name, species, zoo, keeper, sex, born and arrived dates, weight, on display (0/1), an 8-byte BLOB `tag`, notes |
| feedings   | 6,000 | animal, time, food, amount, keeper                                                                             |
| vet_visits | 900   | animal, date, reason, weight, cost, follow-up (0/1)                                                            |
| sightings  | 2,500 | species, date, latitude, longitude, count, observer                                                            |

Two views (`animal_overview`, `endangered_counts`), five indexes and foreign keys throughout. 819,200 bytes; SHA-256 `1ddf1deda254a3297609ec0299dbc056258f0b9d44ed6cff1c5408ccb30444ff` as built on 2026-11-11 (Node 24.13's SQLite). Public domain: CC0.
