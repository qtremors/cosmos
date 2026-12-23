"""Fetch the comets' orbits from JPL Horizons into src/core/CometElements.json. Needs only Python and a connection.

    python scripts/build_comets.py

A comet's orbit changes with every pass of a planet and with its own jets, so each one gets several sets of
elements. The simulation uses the set nearest to its date.
"""
import json
import re
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

URL = 'https://ssd.jpl.nasa.gov/api/horizons.api'
OUTPUT = Path(__file__).resolve().parent.parent / 'src/core/CometElements.json'


def every(years, first, last):
    """Dates a fixed number of years apart."""
    day, days = date.fromisoformat(first), []
    while day <= date.fromisoformat(last):
        days.append(day.isoformat())
        day += timedelta(days=years * 365.25)
    return days


COMETS = {
    # One orbit for each return to the Sun, measured near it.
    # 2026-10-08 is the reference date of the other small bodies.
    'Halley': ('DES=1P;CAP', ['1910-04-20', '1986-02-09', '2026-10-08', '2061-07-28']),
    'Encke': ('DES=2P;CAP', every(3.3, '1901-09-15', '2099-12-31')),
    'Churyumov-Gerasimenko': ('DES=67P;CAP', every(6.5, '1904-11-01', '2099-12-31')),
    'Hale-Bopp': ('DES=1995 O1;CAP', ['1997-04-01']),
    'NEOWISE': ('DES=2020 F3;CAP', ['2020-07-03']),
}


def ask(query):
    """Horizons answers one question at a time, and sometimes drops the line."""
    for wait in (3, 10, 30, None):
        try:
            with urllib.request.urlopen(f'{URL}?{urllib.parse.urlencode(query)}', timeout=60) as reply:
                return reply.read().decode()
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def orbits(command, days):
    julian = ' '.join(f"'{date.fromisoformat(day).toordinal() + 1721424.5}'" for day in days)
    text = ask({
        'format': 'text', 'COMMAND': f"'{command}'", 'OBJ_DATA': "'NO'", 'MAKE_EPHEM': "'YES'", 'EPHEM_TYPE': "'ELEMENTS'", 'CENTER': "'500@10'",
        'REF_PLANE': "'ECLIPTIC'", 'TLIST': julian, 'TLIST_TYPE': "'JD'", 'CSV_FORMAT': "'YES'",
    })
    found = re.search(r'\$\$SOE\n(.*?)\n\$\$EOE', text, re.S)
    if not found or len(found[1].splitlines()) != len(days):
        raise SystemExit(f'Unexpected answer for {command}:\n{text[:2000]}')
    result = []
    for line in found[1].splitlines():
        # Julian day, calendar date, EC, QR, IN, OM, W, Tp, N, ...
        row = [field.strip() for field in line.split(',')]
        epoch, (e, nearest, i, node, peri, perihelion, n) = float(row[0]), map(float, row[2:9])
        result.append({'epoch': epoch, 'e': e, 'i': i, 'node': node, 'peri': peri, 'n': n, 'mean': n * (epoch - perihelion) * 86400, 'a': nearest / (1 - e)})
    return result


def main():
    comets = {}
    for name, (command, days) in COMETS.items():
        comets[name] = orbits(command, days)
        print(f'{name}: {len(days)} orbits')
    OUTPUT.write_text(json.dumps({
        'source': URL,
        'frame': 'J2000 ecliptic; heliocentric; epochs in TDB Julian days; lengths km, times seconds, angles degrees',
        'comets': comets,
    }, indent=2) + '\n')


if __name__ == '__main__':
    main()
