"""Pulls synagogues and Chabad houses out of an OpenStreetMap country file.

  python extract-jewish.py hungary.osm.pbf ../data/jewish/hungary.json

The country files come from download.geofabrik.de. The output is a list of
[lat, lng, kind, name], kind being "s" (synagogue) or "c" (Chabad), and it is
what /api/jewish reads, with no outside service at run time. scripts/jewish-world.mjs runs this for every country.
"""
import json
import re
import sys
import unicodedata

import osmium

CHABAD = re.compile(r"chabad|lubavitch|habad|חב[\"״']?ד|לובביץ", re.I)


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))


def is_chabad(tags):
    keys = ("name", "name:en", "name:he", "operator", "denomination", "brand", "description")
    return any(CHABAD.search(plain(tags[k])) for k in keys if k in tags)


def is_jewish_worship(tags):
    return (tags.get("amenity") == "place_of_worship" and tags.get("religion") == "jewish") or tags.get("building") == "synagogue"


def middle(points):
    return sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)


def read(src):
    """Only what is tagged as Jewish is looked at, and then only the corners of those buildings are fetched.
    Going over every building of a country, with the place of every node in it, took twenty times longer."""
    spots = []  # [tags, kind of thing, id, (lat, lng) or None]
    way_nodes = {}
    relation_ways = {}
    wanted = osmium.filter.TagFilter(("religion", "jewish"), ("building", "synagogue"))
    for obj in osmium.FileProcessor(src).with_filter(wanted):
        tags = {t.k: t.v for t in obj.tags}
        if not is_jewish_worship(tags):
            continue
        if obj.is_node():
            if obj.location.valid():
                spots.append([tags, "n", obj.id, (obj.location.lat, obj.location.lon)])
        elif obj.is_way():
            way_nodes[obj.id] = [n.ref for n in obj.nodes]
            spots.append([tags, "w", obj.id, None])
        elif obj.is_relation():
            members = [m.ref for m in obj.members if m.type == "w" and m.role != "inner"]
            if members:
                relation_ways[obj.id] = members
                spots.append([tags, "r", obj.id, None])

    # A building with a courtyard is a relation: its walls are ways, which were not read yet.
    missing = {w for ways in relation_ways.values() for w in ways} - way_nodes.keys()
    if missing:
        for obj in osmium.FileProcessor(src, osmium.osm.WAY).with_filter(osmium.filter.IdFilter(missing)):
            way_nodes[obj.id] = [n.ref for n in obj.nodes]

    nodes = {n for refs in way_nodes.values() for n in refs}
    at = {}
    if nodes:
        for obj in osmium.FileProcessor(src, osmium.osm.NODE).with_filter(osmium.filter.IdFilter(nodes)):
            if obj.location.valid():
                at[obj.id] = (obj.location.lat, obj.location.lon)

    found = []
    seen = set()
    for tags, what, ident, spot in spots:
        if spot is None:
            refs = way_nodes.get(ident, []) if what == "w" else [n for w in relation_ways[ident] for n in way_nodes.get(w, [])]
            points = [at[n] for n in refs if n in at]
            if not points:
                continue
            spot = middle(points)
        lat, lng = spot
        kind = "c" if is_chabad(tags) else "s"
        name = tags.get("name:he") or tags.get("name") or tags.get("name:en") or ""
        key = (round(lat, 4), round(lng, 4), name)
        if key in seen:
            continue
        seen.add(key)
        found.append([round(lat, 5), round(lng, 5), kind, name[:120]])
    return found


def main(src, out):
    found = read(src)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(found, f, ensure_ascii=False, separators=(",", ":"))
    print(len(found), "places,", sum(1 for x in found if x[2] == "c"), "Chabad")


main(*sys.argv[1:3])
