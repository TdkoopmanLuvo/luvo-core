/**
 * Invented sample documents for measuring order-check (no real companies, orders or people).
 * Each sample lists the differences that are really in it, so a run can be scored.
 */
import type { Finding, OrderCheckInput } from "./task";

export interface OrderSample { name: string; input: OrderCheckInput; expected: Finding["kind"][] }

const order = (lines: [string, string, number, number][], requestedDate = "2027-01-20") => ({
  number: "PO-24017", currency: "EUR", requestedDate,
  lines: lines.map(([sku, description, qty, unitPrice]) => ({ sku, description, qty, unitPrice })),
});

export const ORDER_SAMPLES: OrderSample[] = [
  {
    name: "all-correct",
    input: {
      order: order([["KB-1042", "Kabelgoot 2m", 40, 12.5], ["SL-220", "Schroef M6 (doos)", 10, 8.95]]),
      confirmationText: `ORDERBEVESTIGING\nUw ordernummer: PO-24017\nLeverdatum: 15-01-2027\n\nArtikel   Omschrijving          Aantal   Prijs/st\nKB-1042   Kabelgoot 2m          40       € 12,50\nSL-220    Schroef M6 (doos)     10       € 8,95\n\nTotaal excl. btw: € 589,50`,
    },
    expected: [],
  },
  {
    name: "price-up",
    input: {
      order: order([["KB-1042", "Kabelgoot 2m", 40, 12.5], ["SL-220", "Schroef M6 (doos)", 10, 8.95]]),
      confirmationText: `Order confirmation for your PO-24017\nDelivery: 2027-01-18\n- KB-1042 Kabelgoot 2m, qty 40, unit price EUR 13.20\n- SL-220 Schroef M6 (doos), qty 10, unit price EUR 8.95\nNet total EUR 617.50`,
    },
    expected: ["price"],
  },
  {
    name: "short-and-late",
    input: {
      order: order([["PV-300", "Paneelklem", 200, 1.15], ["RL-9", "Rail 3m", 25, 21.0]], "2027-02-01"),
      confirmationText: `Bevestiging order PO-24017\nWij leveren in week 7 op 12-02-2027.\n\nPV-300 Paneelklem: 150 stuks à 1,15 (restant volgt later)\nRL-9 Rail 3m: 25 stuks à 21,00\n\nTotaal: 697,50`,
    },
    expected: ["qty", "late"],
  },
  {
    name: "missing-line",
    input: {
      order: order([["KB-1042", "Kabelgoot 2m", 40, 12.5], ["SL-220", "Schroef M6 (doos)", 10, 8.95], ["WD-15", "Wanddoos", 30, 2.4]]),
      confirmationText: `Orderbevestiging PO-24017, levering 19-01-2027\nKB-1042  Kabelgoot 2m   40 x 12,50\nSL-220   Schroef M6 (doos)   10 x 8,95\nTotaal excl. btw 589,50`,
    },
    expected: ["missing_line"],
  },
  {
    name: "substitute",
    input: {
      order: order([["LD-40", "LED-armatuur 40W", 12, 64.0]]),
      confirmationText: `Your order PO-24017 is confirmed.\nLD-40 is no longer available; we supply LD-42 LED-armatuur 42W instead.\nLD-42  LED-armatuur 42W  12 pcs  @ 64.00\nDelivery date 2027-01-14. Total 768.00`,
    },
    expected: ["missing_line", "extra_line"],
  },
  {
    name: "total-wrong",
    input: {
      order: order([["KB-1042", "Kabelgoot 2m", 40, 12.5], ["SL-220", "Schroef M6 (doos)", 10, 8.95]]),
      confirmationText: `ORDERBEVESTIGING bij PO-24017 — levering 2027-01-16\nKB-1042 Kabelgoot 2m — 40 — 12,50\nSL-220 Schroef M6 (doos) — 10 — 8,95\nTotaal excl. btw: 598,50`,
    },
    expected: ["total_mismatch"],
  },
  {
    name: "long-list",
    input: {
      order: order([
      ["EL-001", "Wandcontactdoos wit", 60, 3.85],
      ["EL-002", "Schakelaar enkel", 45, 4.2],
      ["EL-003", "Inbouwdoos 60mm", 120, 0.65],
      ["EL-004", "Installatiekabel 3x2,5 (100m)", 4, 89.0],
      ["EL-005", "Lasklem 3-voudig", 200, 0.32],
      ["EL-006", "Aardlekschakelaar 40A", 6, 47.5],
      ["EL-007", "Kabelbinder 200mm (zak)", 15, 2.9],
      ["EL-008", "LED-spot 5W", 36, 6.75],
      ["EL-009", "Dimmer LED 250W", 8, 38.4],
      ["EL-010", "Buis 16mm (3m)", 50, 1.95],
      ["EL-011", "Bocht 16mm", 80, 0.42],
      ["EL-012", "Afdekraam enkel", 60, 1.1]
      ]),
      confirmationText: `Orderbevestiging — uw referentie PO-24017\nVerwachte levering: 22 januari 2027\n\nEL-001  Wandcontactdoos wit\n      aantal 60  prijs € 3,85  regel € 231,00\nEL-002  Schakelaar enkel\n      aantal 45  prijs € 4,20  regel € 189,00\nEL-003  Inbouwdoos 60mm\n      aantal 120  prijs € 0,65  regel € 78,00\nEL-004  Installatiekabel 3x2,5 (100m)\n      aantal 4  prijs € 89,00  regel € 356,00\nEL-005  Lasklem 3-voudig\n      aantal 200  prijs € 0,32  regel € 64,00\nEL-006  Aardlekschakelaar 40A\n      aantal 6  prijs € 49,50  regel € 297,00\nEL-007  Kabelbinder 200mm (zak)\n      aantal 15  prijs € 2,90  regel € 43,50\nEL-008  LED-spot 5W\n      aantal 24  prijs € 6,75  regel € 162,00\nEL-009  Dimmer LED 250W\n      aantal 8  prijs € 38,40  regel € 307,20\nEL-010  Buis 16mm (3m)\n      aantal 50  prijs € 1,95  regel € 97,50\nEL-011  Bocht 16mm\n      aantal 80  prijs € 0,42  regel € 33,60\nEL-012  Afdekraam enkel\n      aantal 60  prijs € 1,10  regel € 66,00\n\nSubtotaal € 1924,80\nBTW 21% € 404,21\nTotaal incl. btw € 2329,01`,
    },
    expected: ["price", "qty", "late"],
  },
  {
    name: "written-date",
    input: {
      order: order([["PV-300", "Paneelklem", 200, 1.15]], "2027-02-01"),
      confirmationText: `Hartelijk dank voor uw bestelling PO-24017. Wij bevestigen 200 stuks PV-300 Paneelklem à € 1,15. Levering op vrijdag 29 januari 2027. Totaalbedrag € 230,00 excl. btw.`,
    },
    expected: [],
  },
  {
    name: "per-hundred",
    input: {
      order: order([["SL-220", "Schroef M6", 1000, 0.09], ["MR-8", "Moer M6", 1000, 0.04]]),
      confirmationText: `ORDER ACK PO-24017 / delivery 2027-01-19\nSL-220 Schroef M6   1.000 st   € 9,50 per 100\nMR-8   Moer M6     1.000 st   € 4,00 per 100\nNet € 135,00`,
    },
    expected: ["price"],
  },
  // Held-out set, written before the price-unit fix (19 Dec 2026).
  {
    name: "pdf-noise",
    input: {
      order: order([["KB-1042", "Kabelgoot 2m", 40, 12.5], ["WD-15", "Wanddoos", 30, 2.4]]),
      confirmationText: `Voorbeeld Groothandel B.V. (fictief)          Pagina 1 van 1
Postbus 1234 · 9999 ZZ Voorbeeldstad · Tel 012-3456789
KvK 00000000

ORDERBEVESTIGING                     Nr. OB-77120
Uw order: PO-24017            Datum: 18-12-2026
Leverdatum: 14-01-2027

Art.nr    Omschrijving        Aantal    Stukprijs    Bedrag
KB-1042   Kabelgoot 2m            40        12,50    500,00
WD-15     Wanddoos                25         2,40     60,00
                              Subtotaal             560,00
Op al onze leveringen zijn onze algemene voorwaarden van toepassing.`,
    },
    expected: ["qty"],
  },
  {
    name: "per-thousand",
    input: {
      order: order([["LK-5", "Lasklem 5-voudig", 5000, 0.045]]),
      confirmationText: `Bevestiging PO-24017: 5.000 st LK-5 Lasklem 5-voudig, prijs € 45,00 per 1000 st, totaal € 225,00. Levering 2027-01-12.`,
    },
    expected: [],
  },
  {
    name: "two-changes-english",
    input: {
      order: order([["RL-9", "Rail 3m", 25, 21.0], ["PV-300", "Paneelklem", 200, 1.15], ["EB-2", "Eindkap", 50, 0.6]], "2027-01-25"),
      confirmationText: `Order acknowledgement — your PO-24017
Item EB-2 Eindkap: 50 pcs at EUR 0.65
Item RL-9 Rail 3m: 25 pcs at EUR 21.00
Item PV-300 Paneelklem: 180 pcs at EUR 1.15 (remaining 20 pcs backordered)
Ship date: January 21, 2027
Order value EUR 764.50`,
    },
    expected: ["price", "qty"],
  },
  {
    name: "all-correct-chatty",
    input: {
      order: order([["LD-40", "LED-armatuur 40W", 12, 64.0], ["KB-1042", "Kabelgoot 2m", 40, 12.5]]),
      confirmationText: `Beste inkoper,

Bedankt voor uw order PO-24017 van vorige week. Goed nieuws: alles is op voorraad. We leveren op 18 januari 2027
de 12 LED-armaturen 40W (LD-40) à € 64,00 en de 40 kabelgoten 2m (KB-1042) à € 12,50.
Het totaal komt daarmee op € 1.268,00 excl. btw. Laat het weten als u nog vragen heeft.

Met vriendelijke groet,
Verkoop binnendienst (fictief voorbeeld)`,
    },
    expected: [],
  },
];
