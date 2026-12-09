/* eslint-disable no-console */

const { existsSync, mkdirSync, rmSync, statSync } = require("fs");
const { dirname, join } = require("path");
const { DatabaseSync } = require("node:sqlite");

const OUT =
  process.argv[2] || join(__dirname, "../samples/dbviewer/animals.sqlite");

let seed = 20_261_111;
const random = () => {
  seed = (seed + 0x6d_2b_79_f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (low, high) => low + random() * (high - low);
const whole = (low, high) => Math.floor(between(low, high + 1));
const day = (from, to) =>
  new Date(
    Date.UTC(from, 0, 1) +
      random() * (Date.UTC(to, 0, 1) - Date.UTC(from, 0, 1))
  )
    .toISOString()
    .slice(0, 10);

const HABITATS = [
  ["Savanna", "Grassland with scattered trees", "Africa", 28.0],
  ["Tropical rainforest", "Dense, wet, warm forest", "South America", 26.5],
  ["Arctic tundra", "Treeless frozen plain", "Arctic", -12.0],
  ["Coral reef", "Shallow warm sea", "Indo-Pacific", 27.0],
  ["Temperate forest", "Broadleaf woodland", "Europe", 10.0],
  ["Desert", "Dry sand and rock", "Africa", 30.0],
  ["Mountains", "High, cold slopes", "Asia", 2.0],
  ["Wetlands", "Marsh, swamp and river", "North America", 18.0],
  ["Open ocean", "Deep, open sea", "Worldwide", 15.0],
  ["Bamboo forest", "Cool mountain bamboo", "Asia", 12.0],
];

const SPECIES = [
  [
    "African elephant",
    "Loxodonta africana",
    "Mammal",
    "Herbivore",
    "Endangered",
    65,
    6000,
    "Savanna",
  ],
  [
    "Lion",
    "Panthera leo",
    "Mammal",
    "Carnivore",
    "Vulnerable",
    14,
    190,
    "Savanna",
  ],
  [
    "Giraffe",
    "Giraffa camelopardalis",
    "Mammal",
    "Herbivore",
    "Vulnerable",
    25,
    1200,
    "Savanna",
  ],
  [
    "Plains zebra",
    "Equus quagga",
    "Mammal",
    "Herbivore",
    "Near threatened",
    25,
    350,
    "Savanna",
  ],
  [
    "Cheetah",
    "Acinonyx jubatus",
    "Mammal",
    "Carnivore",
    "Vulnerable",
    12,
    50,
    "Savanna",
  ],
  [
    "Jaguar",
    "Panthera onca",
    "Mammal",
    "Carnivore",
    "Near threatened",
    15,
    90,
    "Tropical rainforest",
  ],
  [
    "Scarlet macaw",
    "Ara macao",
    "Bird",
    "Herbivore",
    "Least concern",
    50,
    1,
    "Tropical rainforest",
  ],
  [
    "Poison dart frog",
    "Dendrobates tinctorius",
    "Amphibian",
    "Insectivore",
    "Least concern",
    10,
    0.01,
    "Tropical rainforest",
  ],
  [
    "Two-toed sloth",
    "Choloepus didactylus",
    "Mammal",
    "Herbivore",
    "Least concern",
    20,
    6,
    "Tropical rainforest",
  ],
  [
    "Polar bear",
    "Ursus maritimus",
    "Mammal",
    "Carnivore",
    "Vulnerable",
    25,
    450,
    "Arctic tundra",
  ],
  [
    "Arctic fox",
    "Vulpes lagopus",
    "Mammal",
    "Omnivore",
    "Least concern",
    4,
    4,
    "Arctic tundra",
  ],
  [
    "Snowy owl",
    "Bubo scandiacus",
    "Bird",
    "Carnivore",
    "Vulnerable",
    10,
    2,
    "Arctic tundra",
  ],
  [
    "Clownfish",
    "Amphiprion ocellaris",
    "Fish",
    "Omnivore",
    "Least concern",
    8,
    0.25,
    "Coral reef",
  ],
  [
    "Green sea turtle",
    "Chelonia mydas",
    "Reptile",
    "Herbivore",
    "Endangered",
    80,
    160,
    "Coral reef",
  ],
  [
    "Reef manta ray",
    "Mobula alfredi",
    "Fish",
    "Filter feeder",
    "Vulnerable",
    40,
    700,
    "Coral reef",
  ],
  [
    "Red fox",
    "Vulpes vulpes",
    "Mammal",
    "Omnivore",
    "Least concern",
    5,
    6,
    "Temperate forest",
  ],
  [
    "European badger",
    "Meles meles",
    "Mammal",
    "Omnivore",
    "Least concern",
    14,
    12,
    "Temperate forest",
  ],
  [
    "Tawny owl",
    "Strix aluco",
    "Bird",
    "Carnivore",
    "Least concern",
    5,
    0.5,
    "Temperate forest",
  ],
  [
    "Dromedary camel",
    "Camelus dromedarius",
    "Mammal",
    "Herbivore",
    "Least concern",
    40,
    500,
    "Desert",
  ],
  [
    "Fennec fox",
    "Vulpes zerda",
    "Mammal",
    "Omnivore",
    "Least concern",
    12,
    1.3,
    "Desert",
  ],
  [
    "Meerkat",
    "Suricata suricatta",
    "Mammal",
    "Insectivore",
    "Least concern",
    12,
    0.75,
    "Desert",
  ],
  [
    "Snow leopard",
    "Panthera uncia",
    "Mammal",
    "Carnivore",
    "Vulnerable",
    18,
    45,
    "Mountains",
  ],
  [
    "Red panda",
    "Ailurus fulgens",
    "Mammal",
    "Herbivore",
    "Endangered",
    14,
    5,
    "Mountains",
  ],
  [
    "Golden eagle",
    "Aquila chrysaetos",
    "Bird",
    "Carnivore",
    "Least concern",
    30,
    5,
    "Mountains",
  ],
  [
    "American alligator",
    "Alligator mississippiensis",
    "Reptile",
    "Carnivore",
    "Least concern",
    50,
    360,
    "Wetlands",
  ],
  [
    "North American beaver",
    "Castor canadensis",
    "Mammal",
    "Herbivore",
    "Least concern",
    20,
    20,
    "Wetlands",
  ],
  [
    "American flamingo",
    "Phoenicopterus ruber",
    "Bird",
    "Filter feeder",
    "Least concern",
    40,
    2.8,
    "Wetlands",
  ],
  [
    "Bottlenose dolphin",
    "Tursiops truncatus",
    "Mammal",
    "Carnivore",
    "Least concern",
    40,
    300,
    "Open ocean",
  ],
  [
    "Great white shark",
    "Carcharodon carcharias",
    "Fish",
    "Carnivore",
    "Vulnerable",
    70,
    1100,
    "Open ocean",
  ],
  [
    "Giant panda",
    "Ailuropoda melanoleuca",
    "Mammal",
    "Herbivore",
    "Vulnerable",
    20,
    100,
    "Bamboo forest",
  ],
];

const ZOOS = [
  ["Riverside Wildlife Park", "Brookhaven", "Fictland", 1962, 48.5],
  ["Northgate Zoo", "Northgate", "Fictland", 1931, 22.0],
  ["Sunvale Safari", "Sunvale", "Imaginia", 1988, 310.0],
  ["Harbour Aquarium & Zoo", "Port Myra", "Imaginia", 2004, 15.2],
  ["Highpeak Conservation Centre", "Highpeak", "Utopiana", 1975, 96.0],
];

const NAMES = [
  "Ada",
  "Bram",
  "Cleo",
  "Dot",
  "Echo",
  "Fig",
  "Goose",
  "Hazel",
  "Iggy",
  "Juno",
  "Kip",
  "Luna",
  "Mango",
  "Nori",
  "Olive",
  "Pip",
  "Quill",
  "Rumi",
  "Sage",
  "Tango",
  "Umber",
  "Vesper",
  "Willow",
  "Xena",
  "Yuki",
  "Ziggy",
  "Basil",
  "Coco",
  "Dune",
  "Ember",
  "Flint",
  "Gizmo",
  "Honey",
  "Indigo",
  "Jasper",
  "Kiwi",
  "Lotus",
  "Maple",
  "Nova",
  "Onyx",
  "Pepper",
  "Rocket",
  "Saffron",
  "Toffee",
  "Wren",
];
const FIRST = [
  "Alex",
  "Sam",
  "Jordan",
  "Robin",
  "Morgan",
  "Casey",
  "Riley",
  "Jamie",
  "Taylor",
  "Avery",
  "Quinn",
  "Drew",
  "Rowan",
  "Skyler",
  "Emery",
  "Harper",
];
const LAST = [
  "Ashdown",
  "Brightwater",
  "Cobble",
  "Dunmore",
  "Elmsworth",
  "Fairweather",
  "Greystone",
  "Hollowell",
  "Ivers",
  "Juniper",
  "Kettle",
  "Larkspur",
  "Merriweather",
  "Nettle",
  "Oakhurst",
  "Pebbleford",
];
const FOODS = {
  Carnivore: ["Beef", "Chicken", "Rabbit", "Fish"],
  Herbivore: ["Hay", "Leaves", "Fruit", "Vegetables", "Bamboo", "Seeds"],
  Omnivore: ["Insects", "Fruit", "Eggs", "Fish", "Vegetables"],
  Insectivore: ["Crickets", "Mealworms", "Termites"],
  "Filter feeder": ["Krill", "Plankton", "Brine shrimp"],
};
const REASONS = [
  "Annual check-up",
  "Dental check",
  "Vaccination",
  "Limp",
  "Weight loss",
  "Eye infection",
  "Pregnancy scan",
  "Skin condition",
  "Post-transfer check",
];

if (existsSync(OUT)) rmSync(OUT);
mkdirSync(dirname(OUT), { recursive: true });

const db = new DatabaseSync(OUT);

db.exec(`
PRAGMA foreign_keys = ON;
PRAGMA page_size = 4096;

CREATE TABLE habitats (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  region TEXT NOT NULL,
  avg_temperature_c REAL
);

CREATE TABLE species (
  id INTEGER PRIMARY KEY,
  common_name TEXT NOT NULL UNIQUE,
  scientific_name TEXT NOT NULL,
  class TEXT NOT NULL CHECK (class IN ('Mammal', 'Bird', 'Reptile', 'Amphibian', 'Fish')),
  diet TEXT NOT NULL,
  conservation_status TEXT NOT NULL,
  avg_lifespan_years INTEGER,
  avg_weight_kg REAL,
  habitat_id INTEGER NOT NULL REFERENCES habitats(id),
  facts TEXT -- JSON
);

CREATE TABLE zoos (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  founded INTEGER,
  area_hectares REAL
);

CREATE TABLE keepers (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  zoo_id INTEGER NOT NULL REFERENCES zoos(id),
  hired_on TEXT NOT NULL,
  speciality TEXT
);

CREATE TABLE animals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  species_id INTEGER NOT NULL REFERENCES species(id),
  zoo_id INTEGER NOT NULL REFERENCES zoos(id),
  keeper_id INTEGER REFERENCES keepers(id),
  sex TEXT CHECK (sex IN ('F', 'M', 'U')),
  born_on TEXT,
  arrived_on TEXT NOT NULL,
  weight_kg REAL,
  is_on_display INTEGER NOT NULL DEFAULT 1,
  tag BLOB,
  notes TEXT
);

CREATE TABLE feedings (
  id INTEGER PRIMARY KEY,
  animal_id INTEGER NOT NULL REFERENCES animals(id),
  fed_at TEXT NOT NULL,
  food TEXT NOT NULL,
  amount_kg REAL NOT NULL,
  keeper_id INTEGER REFERENCES keepers(id)
);

CREATE TABLE vet_visits (
  id INTEGER PRIMARY KEY,
  animal_id INTEGER NOT NULL REFERENCES animals(id),
  visited_on TEXT NOT NULL,
  reason TEXT NOT NULL,
  weight_kg REAL,
  cost REAL NOT NULL,
  follow_up_needed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sightings (
  id INTEGER PRIMARY KEY,
  species_id INTEGER NOT NULL REFERENCES species(id),
  seen_on TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  count INTEGER NOT NULL,
  observer TEXT
);

CREATE INDEX animals_species ON animals(species_id);
CREATE INDEX animals_zoo ON animals(zoo_id);
CREATE INDEX feedings_animal ON feedings(animal_id, fed_at);
CREATE INDEX vet_visits_animal ON vet_visits(animal_id);
CREATE INDEX sightings_species ON sightings(species_id, seen_on);

CREATE VIEW animal_overview AS
SELECT a.id, a.name, s.common_name AS species, s.class, z.name AS zoo,
       k.first_name || ' ' || k.last_name AS keeper, a.sex, a.born_on, a.weight_kg,
       s.conservation_status
FROM animals a
JOIN species s ON s.id = a.species_id
JOIN zoos z ON z.id = a.zoo_id
LEFT JOIN keepers k ON k.id = a.keeper_id;

CREATE VIEW endangered_counts AS
SELECT z.name AS zoo, s.conservation_status, COUNT(*) AS animals
FROM animals a
JOIN species s ON s.id = a.species_id
JOIN zoos z ON z.id = a.zoo_id
WHERE s.conservation_status IN ('Endangered', 'Vulnerable')
GROUP BY z.name, s.conservation_status;
`);

db.exec("BEGIN");

const habitatId = new Map();
const insertHabitat = db.prepare(
  "INSERT INTO habitats (name, description, region, avg_temperature_c) VALUES (?, ?, ?, ?)"
);
HABITATS.forEach(([name, description, region, temperature], index) => {
  insertHabitat.run(name, description, region, temperature);
  habitatId.set(name, index + 1);
});

const insertSpecies = db.prepare(
  "INSERT INTO species (common_name, scientific_name, class, diet, conservation_status, avg_lifespan_years, avg_weight_kg, habitat_id, facts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
SPECIES.forEach(
  ([common, scientific, kind, diet, status, lifespan, weight, habitat]) => {
    const facts = JSON.stringify({
      nocturnal: random() < 0.3,
      social: random() < 0.6,
      top_speed_kmh: whole(1, 110),
    });
    insertSpecies.run(
      common,
      scientific,
      kind,
      diet,
      status,
      lifespan,
      weight,
      habitatId.get(habitat),
      facts
    );
  }
);

const insertZoo = db.prepare(
  "INSERT INTO zoos (name, city, country, founded, area_hectares) VALUES (?, ?, ?, ?, ?)"
);
for (const zoo of ZOOS) insertZoo.run(...zoo);

const insertKeeper = db.prepare(
  "INSERT INTO keepers (first_name, last_name, zoo_id, hired_on, speciality) VALUES (?, ?, ?, ?, ?)"
);
const keepersOf = new Map();
let keeperCount = 0;
ZOOS.forEach((_, zooIndex) => {
  for (let index = 0; index < 8; index += 1) {
    keeperCount += 1;
    insertKeeper.run(
      pick(FIRST),
      pick(LAST),
      zooIndex + 1,
      day(1995, 2025),
      random() < 0.2
        ? null
        : pick(["Mammal", "Bird", "Reptile", "Amphibian", "Fish"])
    );
    keepersOf.set(zooIndex + 1, [
      ...(keepersOf.get(zooIndex + 1) ?? []),
      keeperCount,
    ]);
  }
});

const insertAnimal = db.prepare(
  "INSERT INTO animals (name, species_id, zoo_id, keeper_id, sex, born_on, arrived_on, weight_kg, is_on_display, tag, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
const animals = [];
for (let index = 0; index < 400; index += 1) {
  const speciesIndex = whole(0, SPECIES.length - 1);
  const [, , , diet, , , weight] = SPECIES[speciesIndex];
  const zoo = whole(1, ZOOS.length);
  const born = random() < 0.1 ? null : day(2000, 2025);
  const tag = Uint8Array.from({ length: 8 }, () => whole(0, 255));
  const keeper = random() < 0.05 ? null : pick(keepersOf.get(zoo));

  insertAnimal.run(
    `${pick(NAMES)}${random() < 0.3 ? ` ${whole(2, 9)}` : ""}`,
    speciesIndex + 1,
    zoo,
    keeper,
    pick(["F", "M", "M", "F", "U"]),
    born,
    born && born > "2015" ? born : day(2015, 2026),
    Math.round(weight * between(0.6, 1.25) * 100) / 100,
    random() < 0.85 ? 1 : 0,
    tag,
    random() < 0.15
      ? pick([
          "Hand-reared",
          "Shy with visitors",
          "Favourite of the keepers",
          "On loan from another zoo",
          "Part of a breeding programme",
        ])
      : null
  );
  animals.push({ diet, id: index + 1, keeper, weight });
}

const insertFeeding = db.prepare(
  "INSERT INTO feedings (animal_id, fed_at, food, amount_kg, keeper_id) VALUES (?, ?, ?, ?, ?)"
);
for (let index = 0; index < 6000; index += 1) {
  const animal = pick(animals);
  const at = `${day(2026, 2027).slice(0, 10)}T${String(whole(7, 18)).padStart(2, "0")}:${String(whole(0, 59)).padStart(2, "0")}:00Z`;

  insertFeeding.run(
    animal.id,
    at,
    pick(FOODS[animal.diet]),
    Math.max(
      0.001,
      Math.round(animal.weight * between(0.01, 0.05) * 1000) / 1000
    ),
    animal.keeper
  );
}

const insertVisit = db.prepare(
  "INSERT INTO vet_visits (animal_id, visited_on, reason, weight_kg, cost, follow_up_needed) VALUES (?, ?, ?, ?, ?, ?)"
);
for (let index = 0; index < 900; index += 1) {
  const animal = pick(animals);

  insertVisit.run(
    animal.id,
    day(2020, 2027),
    pick(REASONS),
    random() < 0.2
      ? null
      : Math.round(animal.weight * between(0.7, 1.2) * 100) / 100,
    Math.round(between(40, 1500) * 100) / 100,
    random() < 0.15 ? 1 : 0
  );
}

const insertSighting = db.prepare(
  "INSERT INTO sightings (species_id, seen_on, latitude, longitude, count, observer) VALUES (?, ?, ?, ?, ?, ?)"
);
for (let index = 0; index < 2500; index += 1) {
  insertSighting.run(
    whole(1, SPECIES.length),
    day(2018, 2027),
    Math.round(between(-60, 80) * 1e5) / 1e5,
    Math.round(between(-180, 180) * 1e5) / 1e5,
    whole(1, 40),
    random() < 0.3 ? null : `${pick(FIRST)} ${pick(LAST)}`
  );
}

db.exec("COMMIT");
db.exec("VACUUM");

const counts = [
  "habitats",
  "species",
  "zoos",
  "keepers",
  "animals",
  "feedings",
  "vet_visits",
  "sightings",
].map(
  (table) =>
    `${table} ${db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n}`
);

db.close();
console.log(
  `[animals] ${OUT}: ${statSync(OUT).size} bytes; ${counts.join(", ")}`
);
