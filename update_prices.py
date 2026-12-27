"""Collects market prices for the app. GitHub Actions runs it; it needs only Python.

Usage: update_prices.py PREVIOUS.json OUTPUT.json
A source that fails keeps its previous value and time, so the app can see how old it is.
"""
import html, json, re, statistics, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

iso = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/"
BANKS = "https://banklive.net/en/exchange-rate-%s-to-EGP-today"


def read(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read(5_000_000).decode("utf-8", "replace")


def yahoo(symbol):
    m = json.loads(read(YAHOO + symbol + "?range=1d&interval=1d"))["chart"]["result"][0]["meta"]
    return float(m["regularMarketPrice"]), iso(m["regularMarketTime"])


def weekly(symbol):
    r = json.loads(read(YAHOO + symbol + "?range=1y&interval=1wk"))["chart"]["result"][0]
    return {iso(t)[:10]: c for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c}


def gold():
    j = json.loads(read("https://api.gold-api.com/price/XAU"))
    return float(j["price"]), j["updatedAt"]


def edahab(page):
    """The public home page: gold 24K (shops sell, shops pay), euro and dollar."""
    def nth(mark, n):
        cells = page.partition(mark)[2].split('<span class="num')
        return float(re.match(r"[^>]*>\s*([\d,.]+)\s*<", cells[n])[1].replace(",", ""))
    t = re.search(r'<time datetime="([^"]+)"', page)[1]
    t = iso(datetime.fromisoformat(t.replace("Z", "+00:00")).timestamp())
    out, sell, buy = {}, nth(">24</span>", 1), nth(">24</span>", 2)
    if sell * 0.9 < buy <= sell:
        out = {"edSell": (sell, t), "edBuy": (buy, t)}
    for name, mark in (("edEur", ">EUR</span>"), ("edUsd", ">USD</span>")):
        try:
            out[name] = (nth(mark, 1), t)
        except (IndexError, TypeError, ValueError):
            pass
    return out


def banks(page, now):
    """What Egyptian banks pay for one unit, and what they charge: the middle bank of all those listed."""
    buy, sell = [], []
    for row in re.findall(r"<tr.*?</tr>", page.partition("banklive-table")[2].partition("</table>")[0], re.S):
        cells = [" ".join(html.unescape(re.sub(r"<[^>]+>", " ", c)).split()) for c in re.findall(r"<td.*?</td>", row, re.S)]
        try:
            b, s = (float(c.split()[0].replace(",", "")) for c in cells[1:3])
        except (IndexError, ValueError):
            continue
        if s * 0.95 < b <= s:
            buy.append(b)
            sell.append(s)
    if len(buy) < 5:
        raise ValueError(f"only {len(buy)} banks listed")
    return round(statistics.median(buy), 4), round(statistics.median(sell), 4), now, len(buy)


def build(got, old, now):
    """Turns raw answers into {name: [EGP value, market time, source]}, keeping old values for what is missing."""
    v = dict(old.get("v", {}))
    usd = got.get("egp")
    if usd and usd[0] > 0:
        v["usd"] = [round(usd[0], 4), usd[1], "Yahoo Finance"]
        for name, inverse in (("eur", False), ("gbp", False), ("sar", True), ("aed", True)):
            q = got.get(name)
            if q and q[0] > 0:
                v[name] = [round(usd[0] / q[0] if inverse else usd[0] * q[0], 4), min(usd[1], q[1]), "Yahoo Finance"]
    if got.get("xau") and got["xau"][0] > 0:
        v["xau"] = [got["xau"][0], got["xau"][1], "World gold price"]
    for name, q in (got.get("page") or {}).items():
        if q[0] > 0:
            v[name] = [q[0], q[1], "eDahab"]
    for name, q in (("Eur", got.get("bankEur")), ("Usd", got.get("bankUsd"))):
        if q:
            v["bank" + name] = [q[0], q[2], f"middle of {q[3]} Egyptian banks"]
            v["bankSell" + name] = [q[1], q[2], f"middle of {q[3]} Egyptian banks"]
    trend = old.get("trend")
    if all(got.get(k) for k in ("tGold", "tEur", "tUsd")):
        last, rows = {}, []
        days = sorted(set(got["tGold"]) | set(got["tEur"]) | set(got["tUsd"]))
        for d in days:
            for k in ("tGold", "tEur", "tUsd"):
                last[k] = got[k].get(d, last.get(k))
            if all(last.get(k) for k in ("tGold", "tEur", "tUsd")):
                rows.append([d, round(last["tGold"] * last["tUsd"] / 31.1034768, 2), round(last["tEur"] * last["tUsd"], 3), round(last["tUsd"], 3)])
        trend = {"day": now[:10], "rows": rows}
    return {"at": now, "v": v, "trend": trend}


def main():
    try:
        with open(sys.argv[1], encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = {}
    now = iso(datetime.now(timezone.utc).timestamp())
    jobs = {"egp": lambda: yahoo("EGP=X"), "eur": lambda: yahoo("EURUSD=X"), "gbp": lambda: yahoo("GBPUSD=X"), "sar": lambda: yahoo("SAR=X"),
            "aed": lambda: yahoo("AED=X"), "xau": gold, "page": lambda: edahab(read("https://edahabapp.com/")),
            "bankEur": lambda: banks(read(BANKS % "EUR"), now), "bankUsd": lambda: banks(read(BANKS % "USD"), now)}
    if (old.get("trend") or {}).get("day") != now[:10]:
        jobs.update(tGold=lambda: weekly("GC=F"), tEur=lambda: weekly("EURUSD=X"), tUsd=lambda: weekly("EGP=X"))
    got = {}
    with ThreadPoolExecutor(5) as pool:
        for k, f in {k: pool.submit(f) for k, f in jobs.items()}.items():
            try:
                got[k] = f.result()
            except Exception as e:
                print(f"{k} failed: {type(e).__name__}: {e}", file=sys.stderr)
    if not got:
        sys.exit("No source answered.")
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        json.dump(build(got, old, now), f, separators=(",", ":"))
    print("Updated:", ", ".join(got))


if __name__ == "__main__":
    main()
