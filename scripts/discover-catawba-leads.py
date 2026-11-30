"""Import official county notices into WholeStack through registered sources."""
import argparse
import json
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from html.parser import HTMLParser
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

SOURCE = "https://www.catawbacountync.gov/county-services/tax/online-search/search-foreclosure-sales/"
HEADERS = ("address", "lrk/reid", "auction date", "starting bid", "case #")


class TableRows(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def candidates(html, today):
    parser = TableRows()
    parser.feed(html)
    columns = None
    found_table = False
    records = {}
    for row in parser.rows:
        labels = [cell.lower() for cell in row]
        if all(header in labels for header in HEADERS):
            columns = [labels.index(header) for header in HEADERS]
            found_table = True
            continue
        if columns is None or not any(row) or any("no sales currently scheduled" in x for x in labels):
            continue
        if len(row) != 6 or max(columns) >= len(row):
            continue
        address, parcel, date, bid, case = (row[index] for index in columns)
        if not any((address, parcel, date, bid, case)):
            continue
        if not all((address, parcel, date, case)):
            raise ValueError("An official notice is missing required fields")
        clean_date = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", date, flags=re.I)
        sale_date = datetime.strptime(clean_date, "%B %d, %Y").date()
        if sale_date < today:
            continue
        key = "nc:catawba:tax-foreclosure:" + case.upper() + ":" + re.sub(r"\s+", "", parcel)
        records[key] = dict(key=key, address=address, parcel=parcel, auctionDate=sale_date.isoformat(),
                            startingBid=bid, sourceUrl=SOURCE, caseNumber=case)
    if not found_table:
        raise ValueError("Official foreclosure table format was not recognized")
    return list(records.values())


@dataclass(frozen=True)
class CountySource:
    url: str
    timezone: str
    ingest_path: str
    parse: Callable[[str, date], list[dict[str, str]]]


SOURCES = {
    "nc-catawba-tax-foreclosure": CountySource(
        url=SOURCE,
        timezone="America/New_York",
        ingest_path="/lead-discovery/catawba",
        parse=candidates,
    ),
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--source", choices=SOURCES, default="nc-catawba-tax-foreclosure")
    args = parser.parse_args()
    source = SOURCES[args.source]
    with urlopen(Request(source.url, headers={"User-Agent": "WholeStack public county notice reader"}), timeout=30) as response:
        html = response.read(4_000_001)
    if len(html) > 4_000_000:
        raise ValueError("County source response exceeded size limit")
    today = datetime.now(ZoneInfo(source.timezone)).date()
    records = source.parse(html.decode("utf-8-sig"), today)
    if args.preview:
        print(f"Source verified. {len(records)} current notice(s). Preview made no writes.")
        return
    origin = urlsplit(os.environ["WHOLESTACK_LEAD_CONVEX_URL"])
    token = os.environ["WHOLESTACK_LEAD_INGEST_TOKEN"]
    if (origin.scheme != "https" or not origin.netloc.endswith(".convex.site")
            or origin.path not in ("", "/") or origin.query or origin.fragment or len(token) < 32):
        raise ValueError("Configure a Convex HTTPS origin and dedicated ingest secret")
    request = Request(
        f"https://{origin.netloc}{source.ingest_path}",
        data=json.dumps({"records": records}).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
        method="POST",
    )
    with urlopen(request, timeout=30) as response:
        result = json.load(response)
    if result.get("accepted") != len(records):
        raise RuntimeError("Convex did not acknowledge the complete source snapshot")
    print(f"Convex accepted {len(records)} current notice(s).")


if __name__ == "__main__":
    main()
