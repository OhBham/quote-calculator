# QuoteSheet — Instant Quoting for a Small Sheet-Metal Fab Shop

A single-page tool for a one-person sheet-metal cutting shop to answer the
question that decides whether a job is worth taking: **what should I charge
for this, and can I quote it before the customer walks away?**

It prices a job line by line — material, cutting, bends, finish, and labor —
applies a markup and an optional rush multiplier, and produces a quote a
customer can read: a live summary on screen, a printable page, or a CSV
export. Quotes save in the browser so a repeat job can be re-quoted in
seconds.

Companion project to **ShopStock** (demand forecasting and inventory for
the same shop), in the same repo family. ShopStock answers "what do I have
and what should I order"; QuoteSheet answers "what do I charge."

## Live demo

Try it here: https://ohbham.github.io/quote-calculator/

The demo runs entirely in your browser with sample data. Nothing is uploaded anywhere.

## Why I built this

I work as a Customer Success Manager at Amazon Vendor Services, managing 20 vendor accounts and an $850M+ portfolio, and I am also building a one-person sheet-metal manufacturing venture with cutting outsourced through SendCutSend while I work toward my own plasma table. Vendors lose jobs or margin on slow or sloppy quotes. I built QuoteSheet so quoting takes minutes with the math shown, and a customer gets a clean quote while the job is still fresh.

## Who it is for

A one-person fabrication shop that buys material in sheets, cuts parts to
order, and quotes jobs by hand today — usually by guessing, rounding down,
or spending an evening on a spreadsheet. The seeded demo quote is modeled
on a Puget Sound shop cutting aluminum 5052-H32 and 6061-T6, mild steel,
stainless 304, copper C110, and brass C260.

## How to run it

No build step, no server, no dependencies. Two options:

1. **Open it directly:** download or clone this repo and open `index.html`
   in any modern browser.
2. **GitHub Pages:** in the repo, go to Settings → Pages, set the source to
   the `main` branch (root folder), and open the published URL.

Your quotes and pricing settings are stored in the browser's localStorage,
so they persist between visits on the same machine. Nothing is sent
anywhere.

## Screenshots

![QuoteSheet quote builder](screenshots/quotesheet-quote.png)

## Features

- **Quote builder** — add, edit, and delete line items. Each item takes a
  material, thickness/gauge, part dimensions (L × W), quantity, cut length
  or perimeter, number of bends, finish, and a rush flag at the quote level.
- **Live quote summary** — per-item cost breakdown (material, cutting,
  bends, finish, labor) plus subtotal, markup, rush, and total, updated
  as you type.
- **Saved quotes** — save a quote, load it back to keep editing, or delete
  it when the job is done.
- **Printable / exportable** — print a clean quote page for the customer,
  or export the quote as CSV for your records.
- **Pricing settings** — every rate is editable: the material price table
  ($/sq ft by material and thickness), cutting rate by material, shop/labor
  rate, setup and handling time, bend and finish rates, markup, and the
  rush multiplier.
- **Sample quote on first load** — a small batch of aluminum brackets and
  copper bus bars, so the page opens with something real to look at.

## Pricing model

Every rate below is an editable placeholder default, not a live supplier
price. Check the settings panel against your real costs before quoting a
paying job.

Per line item, costs are computed at cost, then markup is applied to the
quote subtotal, then the rush multiplier (if the quote is flagged rush)
multiplies the marked-up total:

| Cost | Formula |
| --- | --- |
| Material | (L × W ÷ 144) sq ft × price per sq ft × quantity |
| Cutting | cut length (in) × cutting rate ($/in, by material) × quantity |
| Bends | bends per part × bend rate × quantity |
| Finish | deburr: $/part × quantity; powder coat / anodize: $/sq ft × total area |
| Labor | (setup min per line item + handling min × quantity) ÷ 60 × shop rate ($/hr) |
| **Subtotal** | sum of the five costs, over all line items |
| **Markup** | subtotal × markup rate (default 20%) |
| **Rush** | (subtotal + markup) × (rush multiplier − 1), only when flagged rush (default ×1.5) |

**Default rates** (all editable in Pricing Settings):

- Shop / labor rate: $95/hr; setup 10 min per line item; handling 3 min per part
- Bend: $1.50 per bend; deburr $0.75 per part; powder coat $4.50/sq ft; anodize $3.00/sq ft
- Cutting: aluminum $0.07/in, mild steel $0.08/in, stainless 304 $0.12/in, copper C110 $0.15/in, brass C260 $0.11/in
- Material prices: per sq ft by thickness, e.g. aluminum 5052-H32 0.063" at $3.60/sq ft, mild steel A36 0.1875" (3/16") at $6.10/sq ft, stainless 304 0.1875" at $14.80/sq ft, copper C110 0.125" at $25.00/sq ft, brass C260 0.125" at $22.50/sq ft. Full table in the app.
- Markup 20%; rush multiplier ×1.5

**Why markup applies after labor, and rush last.** Labor is a real cost
(the shop rate already includes overhead in the default), so it is marked
up like everything else. Rush is applied last because it prices the
disruption to the whole job — bumping other work, overtime, and expedited
handling — not just one line item.

## Validation

- Quantity and dimensions must be greater than 0; bends and cut length
  must be 0 or more; quantities and bends must be whole numbers.
- **Finish / material compatibility:** anodize is aluminum-only. Trying
  to anodize steel, stainless, copper, or brass is rejected with a
  message explaining why — never silently allowed.

## Copper note

Copper C110 and brass C260 were added to this shop's capability list in
December 2026. Copper plasma cutting stays outsourced — that affects who
cuts the part, not the price math here. If your outsourced copper cutting
costs more than the in-house rate, raise the copper cutting rate in
Pricing Settings until it matches the vendor's invoice.

## Data model

- **Line item:** part name, material, thickness, length, width,
  quantity, cut length per part, bends per part, finish.
- **Quote:** name, customer (optional), date, rush flag, line items.
- **Settings:** shop rate, setup/handling minutes, bend/deburr/powder/
  anodize rates, markup, rush multiplier, cutting rates by material, and
  material prices by thickness.

## Demo data note

The seeded sample quote and all prices are realistic example data for a
demo, not a real shop's records or live supplier quotes. No customer names
or supplier contact details are included; replace the sample with your own
jobs.

## Built with

Plain HTML, CSS, and JavaScript — no frameworks, no build step, no external
fonts or libraries, so the page works offline and on GitHub Pages as-is.

Built with AI assistance (Muse) as a portfolio project. Max Parmacek
reviewed the scope and the domain details; the pricing model and the seeded
data are his shop's real materials and part types.
