"""Prepare a reviewed UK term catalog at development time; no application upload step.

Usage: python scripts/prepare-uk-catalog.py SOURCE.xlsx src/data/spring-2027.json
Requires openpyxl. The input workbook is read-only and never modified.
"""
import collections
import datetime
import hashlib
import json
import pathlib
import re
import sys

import openpyxl


def prepare(source):
    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True)
    sheet = workbook["Data"]
    values = list(sheet.iter_rows(values_only=True))
    headers = values[0]
    groups = collections.defaultdict(list)
    courses = {}
    names = set()
    rows_count = 0
    for number, values_row in enumerate(values[1:], 2):
        if not any(value not in (None, "") for value in values_row):
            continue
        row = dict(zip(headers, values_row))
        code = re.sub(r"\s+", " ", str(row["Module (Abbrev.)"]).strip())
        section = str(row["Event Package (Abbrev.)"]).removeprefix("Section ").strip()
        official_id = str(row["Event Package ID"])
        if not re.fullmatch(r"[A-Z]+ \d[\w-]*", code) or not section or not official_id:
            raise ValueError(f"Row {number}: invalid course/section identity")
        start_date, end_date = row["Start Date"], row["End Date"]
        if not isinstance(start_date, datetime.datetime) or not isinstance(end_date, datetime.datetime):
            raise ValueError(f"Row {number}: missing date range")
        if not (start_date.year == 2027 and start_date.month == 1 and end_date.year == 2027 and end_date.month == 5):
            raise ValueError("This preparation profile is specifically for Spring 2027")
        credits = float(row["Maximum Credits"] or 0)
        course = courses.setdefault(code, {"id": code, "name": str(row["Event Package (Description)"]).strip(), "credits": credits, "area": code.split()[0]})
        if credits > 0:
            if course["credits"] not in (0, credits):
                raise ValueError(f"Row {number}: inconsistent course credits")
            course["credits"] = credits
        title = str(row["Event Package (Description)"]).strip()
        if course["name"] != title:
            course["name"] = f"{code} (section titles vary)"
        instructor = str(row["Business Event Instructor (Desc.)"] or "").strip()
        if instructor:
            names.add(instructor)
        days = [day for day, label in zip(["Mon", "Tue", "Wed", "Thu", "Fri"], ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) if row[label]]
        if row["Saturday"] or row["Sunday"]:
            raise ValueError(f"Row {number}: weekend meeting requires domain extension")
        start, end = row["Start time"], row["End time"]
        scheduled = bool(days)
        if scheduled and (not isinstance(start, datetime.time) or not isinstance(end, datetime.time) or start >= end):
            raise ValueError(f"Row {number}: invalid scheduled meeting")
        if not days and (str(start) != "00:00:00" or str(end) != "00:00:00"):
            raise ValueError(f"Row {number}: nonzero time with no meeting days")
        room = " ".join(str(row[key]).strip() for key in ["Building", "Room"] if row[key])
        component = {"id": str(row["Object ID"]), "name": str(row["Name"] or ""), "room": room, "sourceInstructor": instructor, "sourceRow": number, "startDate": start_date.date().isoformat(), "endDate": end_date.date().isoformat(), "scheduled": scheduled}
        meetings = [{"day": day, "start": start.strftime("%H:%M"), "end": end.strftime("%H:%M"), "room": room, "componentId": component["id"], "componentName": component["name"], "startDate": component["startDate"], "endDate": component["endDate"]} for day in days]
        capacity = int(row["Maximum capacity"] or 0)
        groups[official_id].append({"code": code, "number": section, "title": title, "component": component, "meetings": meetings, "seats": capacity})
        rows_count += 1
    sections = []
    for official_id, rows in groups.items():
        first = rows[0]
        if any((r["code"], r["number"], r["seats"]) != (first["code"], first["number"], first["seats"]) for r in rows):
            raise ValueError(f"Conflicting package details: {official_id}")
        components = [r["component"] for r in rows]
        meetings = [m for r in rows for m in r["meetings"]]
        rooms = list(dict.fromkeys(c["room"] for c in components if c["room"]))
        instructors = list(dict.fromkeys(c["sourceInstructor"] for c in components if c["sourceInstructor"]))
        sections.append({"id": f"UK-{official_id}", "externalId": official_id, "courseId": first["code"], "number": first["number"], "title": first["title"], "meetings": meetings, "seats": first["seats"], "room": " / ".join(rooms), "components": components, "status": "active" if meetings and all(c["scheduled"] for c in components) else "unscheduled", "sourceInstructor": "; ".join(instructors), "source": {"file": source.name, "sheet": "Data", "rows": [c["sourceRow"] for c in components]}})
    faculty = [{"id": "UK-F-" + hashlib.sha256(name.encode()).hexdigest()[:12], "name": name, "title": "Instructor listed in source", "initials": "".join(part[0] for part in name.split()[:2]), "qualified": [], "maxCredits": 0} for name in sorted(names)]
    return {"term": {"id": "spring-2027", "name": "Spring 2027"}, "source": {"file": source.name, "sheet": "Data", "sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "rows": rows_count, "startDate": "2027-01-11", "endDate": "2027-05-07"}, "courses": sorted(courses.values(), key=lambda c: c["id"]), "sections": sorted(sections, key=lambda s: (s["courseId"], s["number"])), "faculty": faculty}


if __name__ == "__main__":
    source = pathlib.Path(sys.argv[1])
    destination = pathlib.Path(sys.argv[2])
    catalog = prepare(source)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"rows": catalog["source"]["rows"], "sections": len(catalog["sections"]), "courses": len(catalog["courses"]), "faculty": len(catalog["faculty"])}))
