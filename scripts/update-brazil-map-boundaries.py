"""Refresh public IBGE Malhas v3 boundaries for dashboard camera selection."""
import concurrent.futures
import gzip
import json
from pathlib import Path
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1] / "src" / "shared"
BASE = "https://servicodados.ibge.gov.br/api/v3/malhas"
QUERY = "formato=application/vnd.geo+json&qualidade=minima"


def fetch(path, subdivision):
    url = f"{BASE}/{path}?intrarregiao={subdivision}&{QUERY}"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                return json.load(response)
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


states = fetch("paises/BR", "UF")
codes = [feature["properties"]["codarea"] for feature in states["features"]]


def municipalities(code):
    return code, fetch(f"estados/{code}", "municipio")["features"]


with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    cities = dict(pool.map(municipalities, codes))
ROOT.joinpath("brazil-states.geojson.json").write_text(
    json.dumps(states, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
)
raw = json.dumps(cities, separators=(",", ":"), ensure_ascii=False).encode()
with ROOT.joinpath("brazil-municipalities.json.gz").open("wb") as output:
    with gzip.GzipFile(filename="", mode="wb", fileobj=output, mtime=0) as archive:
        archive.write(raw)
