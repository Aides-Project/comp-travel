"""Build a review candidate from an authorized, locally extracted MBTA feed.

Usage: python3 scripts/gtfs-slice.py GTFS_DIRECTORY ROUTE_ID STOP_ID YYYYMMDD
Prints JSON for the host's TransitSchedule decoder. This does not grant access
or modify the application, operator review or component package.
"""
import argparse
import csv
from datetime import datetime
import json
from pathlib import Path
import re


def valid(value, limit=80):
    if not value or len(value.encode()) > limit or not value.isprintable():
        raise ValueError("Missing or unsupported field")
    return value


def identifier(value):
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", value):
        raise ValueError("Unsupported identifier")
    return value


def seconds(value):
    if not re.fullmatch(r"(?:[0-3]?[0-9]|4[0-7]):[0-5][0-9]:[0-5][0-9]", value):
        raise ValueError("Missing or unsupported departure time")
    hour, minute, second = map(int, value.split(":"))
    return hour * 3600 + minute * 60 + second


def build(folder, route, stop, day):
    identifier(route)
    identifier(stop)
    if not re.fullmatch(r"20[0-9]{6}", day):
        raise ValueError("Expected a service day in YYYYMMDD")
    weekday = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")[
        datetime.strptime(day, "%Y%m%d").weekday()
    ]

    def rows(table, optional=False):
        path = folder / (table + ".txt")
        if path.is_symlink():
            raise ValueError("Symlink in feed")
        if optional and not path.exists():
            return
        if not path.is_file():
            raise ValueError("Missing feed table")
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
                raise ValueError("Invalid column names")
            for row in reader:
                if None in row or None in row.values():
                    raise ValueError("Malformed row")
                yield row

    feed, = rows("feed_info")
    if not feed["feed_start_date"] <= day <= feed["feed_end_date"]:
        raise ValueError("Service day is outside the static feed")
    line, = (row for row in rows("routes") if row["route_id"] == route)
    agency, = (row for row in rows("agency") if row["agency_id"] == line["agency_id"])
    if agency["agency_timezone"] != "America/New_York":
        raise ValueError("Unexpected agency time zone")
    platform, = (row for row in rows("stops") if row["stop_id"] == stop)
    if platform.get("location_type", "") not in ("", "0"):
        raise ValueError("Choose a boarding stop")

    services = set()
    for row in rows("calendar", optional=True):
        if row["start_date"] <= day <= row["end_date"] and row[weekday] == "1":
            services.add(row["service_id"])
    exceptions = set()
    for row in rows("calendar_dates", optional=True):
        if row["date"] != day:
            continue
        service = row["service_id"]
        if service in exceptions or row["exception_type"] not in ("1", "2"):
            raise ValueError("Conflicting calendar exception")
        exceptions.add(service)
        if row["exception_type"] == "1":
            services.add(service)
        else:
            services.discard(service)
    if not any((folder / name).is_file() for name in ("calendar.txt", "calendar_dates.txt")):
        raise ValueError("No service calendar")

    selected = {}
    for trip in rows("trips"):
        if trip["route_id"] == route and trip["service_id"] in services:
            key = identifier(trip["trip_id"])
            if key in selected or trip["direction_id"] not in ("0", "1"):
                raise ValueError("Ambiguous trip")
            selected[key] = trip
    if any(row["trip_id"] in selected for row in rows("frequencies", optional=True)):
        raise ValueError("Frequency trips require a separate review")

    sequences = {key: {} for key in selected}
    for row in rows("stop_times"):
        key = row["trip_id"]
        if key not in selected:
            continue
        position = int(row["stop_sequence"])
        if position < 0 or position in sequences[key]:
            raise ValueError("Invalid or duplicate stop sequence")
        sequences[key][position] = row

    departures = []
    for key, trip in selected.items():
        ordered = sorted(sequences[key].items())
        if not ordered:
            raise ValueError("Missing trip stop times")
        start = ordered[0][1]["departure_time"].zfill(8)
        first = seconds(start)
        visits = sum(row["stop_id"] == stop for _, row in ordered)
        for sequence, row in ordered:
            if row["stop_id"] != stop or row.get("pickup_type", "") not in ("", "0"):
                continue
            # Last stop is arrival-only even if pickup_type is unspecified.
            if sequence == ordered[-1][0]:
                continue
            departure = seconds(row["departure_time"])
            if departure < first:
                raise ValueError("Departure before start")
            departures.append({
                "id": key, "direction": int(trip["direction_id"]),
                "destination": valid(row.get("stop_headsign") or trip["trip_headsign"], 160),
                "start": start, "sequence": sequence, "seconds": departure, "repeats": visits > 1
            })
    if len(departures) > 4096:
        raise ValueError("Oversized stop timetable")
    return {
        "version": valid(feed["feed_version"], 120), "agency": identifier(agency["agency_id"]),
        "route": route, "type": int(line["route_type"]), "day": day,
        "stop": stop, "station": identifier(platform["parent_station"]) if platform.get("parent_station") else None,
        "name": valid(platform["stop_name"], 160),
        "trips": sorted(departures, key=lambda item: (item["seconds"], item["id"], item["sequence"]))
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("route")
    parser.add_argument("stop")
    parser.add_argument("day")
    args = parser.parse_args()
    try:
        print(json.dumps(build(args.folder, args.route, args.stop, args.day), ensure_ascii=False))
    except (ValueError, KeyError, OSError, csv.Error) as error:
        parser.error(str(error))
