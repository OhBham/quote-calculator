/* QuoteSheet — instant quoting for a small sheet-metal fab shop.
 * Plain JS, zero dependencies. Pricing logic is pure functions
 * (priceLineItem, priceQuote) so it can be tested outside the browser.
 * All rates below are editable placeholder defaults — see README.
 */

'use strict';

/* ------------------------------------------------------------------ */
/* Pricing model                                                       */
/*                                                                     */
/* Per line item, all costs are computed at cost, then a markup is     */
/* applied to the quote subtotal, then the rush multiplier (if set)    */
/* multiplies the marked-up total.                                     */
/*                                                                     */
/*   material  = (L x W / 144) sq ft x pricePerSqFt x qty             */
/*   cutting   = cut length (in) x cutting rate ($/in) x qty          */
/*   bends     = bends per part x bend rate x qty                     */
/*   finish    = deburr: $/part x qty; powder coat / anodize:         */
/*               $/sq ft x total area                                 */
/*   labor     = (setup min per line item + handling min x qty)       */
/*               / 60 x shop rate ($/hr)                              */
/*   subtotal  = sum of the five costs above, over all items          */
/*   total     = subtotal x (1 + markup) x (rush ? rushMult : 1)      */
/* ------------------------------------------------------------------ */

/* Material catalog: thickness options in inches with a $/sq ft price.
 * Prices are realistic placeholder defaults for sheet stock, not live
 * supplier quotes. Edit them in Pricing Settings. */
var MATERIALS = {
  'al5052': {
    label: 'Aluminum 5052-H32',
    isAluminum: true,
    cutRate: 0.07,
    thicknesses: [
      { inches: 0.040, label: '0.040" (18 ga)', price: 2.80 },
      { inches: 0.063, label: '0.063" (16 ga)', price: 3.60 },
      { inches: 0.080, label: '0.080" (14 ga)', price: 4.40 },
      { inches: 0.125, label: '0.125" (1/8")', price: 6.20 },
      { inches: 0.190, label: '0.190" (3/16")', price: 9.00 },
      { inches: 0.250, label: '0.250" (1/4")', price: 11.50 }
    ]
  },
  'al6061': {
    label: 'Aluminum 6061-T6',
    isAluminum: true,
    cutRate: 0.07,
    thicknesses: [
      { inches: 0.063, label: '0.063" (16 ga)', price: 3.90 },
      { inches: 0.080, label: '0.080" (14 ga)', price: 4.70 },
      { inches: 0.125, label: '0.125" (1/8")', price: 6.60 },
      { inches: 0.190, label: '0.190" (3/16")', price: 9.60 },
      { inches: 0.250, label: '0.250" (1/4")', price: 12.40 },
      { inches: 0.375, label: '0.375" (3/8")', price: 18.00 }
    ]
  },
  'a36': {
    label: 'Mild Steel A36',
    isAluminum: false,
    cutRate: 0.08,
    thicknesses: [
      { inches: 0.060, label: '0.060" (16 ga)', price: 2.20 },
      { inches: 0.075, label: '0.075" (14 ga)', price: 2.70 },
      { inches: 0.105, label: '0.105" (12 ga)', price: 3.60 },
      { inches: 0.135, label: '0.135" (10 ga)', price: 4.50 },
      { inches: 0.1875, label: '0.1875" (3/16")', price: 6.10 },
      { inches: 0.250, label: '0.250" (1/4")', price: 7.80 },
      { inches: 0.375, label: '0.375" (3/8")', price: 11.20 }
    ]
  },
  'ss304': {
    label: 'Stainless 304',
    isAluminum: false,
    cutRate: 0.12,
    thicknesses: [
      { inches: 0.060, label: '0.060" (16 ga)', price: 5.40 },
      { inches: 0.075, label: '0.075" (14 ga)', price: 6.60 },
      { inches: 0.105, label: '0.105" (12 ga)', price: 8.80 },
      { inches: 0.135, label: '0.135" (10 ga)', price: 10.90 },
      { inches: 0.1875, label: '0.1875" (3/16")', price: 14.80 },
      { inches: 0.250, label: '0.250" (1/4")', price: 19.00 }
    ]
  },
  'cu110': {
    label: 'Copper C110',
    isAluminum: false,
    cutRate: 0.15,
    thicknesses: [
      { inches: 0.032, label: '0.032" (20 ga)', price: 7.50 },
      { inches: 0.0625, label: '0.0625" (1/16")', price: 13.50 },
      { inches: 0.125, label: '0.125" (1/8")', price: 25.00 },
      { inches: 0.1875, label: '0.1875" (3/16")', price: 36.00 },
      { inches: 0.250, label: '0.250" (1/4")', price: 47.00 }
    ]
  },
  'brass260': {
    label: 'Brass C260',
    isAluminum: false,
    cutRate: 0.11,
    thicknesses: [
      { inches: 0.032, label: '0.032" (20 ga)', price: 6.80 },
      { inches: 0.0625, label: '0.0625" (1/16")', price: 12.20 },
      { inches: 0.125, label: '0.125" (1/8")', price: 22.50 },
      { inches: 0.1875, label: '0.1875" (3/16")', price: 32.50 },
      { inches: 0.250, label: '0.250" (1/4")', price: 42.00 }
    ]
  }
};

/* Finishes. Anodize is aluminum-only; anything else is rejected at
 * validation time with a warning, never silently allowed. */
var FINISHES = {
  none:    { label: 'None',        perSqFt: 0,    perPart: 0 },
  deburr:  { label: 'Deburr',      perSqFt: 0,    perPart: null }, // rate from settings
  powder:  { label: 'Powder coat', perSqFt: null, perPart: 0 },    // rate from settings
  anodize: { label: 'Anodize',     perSqFt: null, perPart: 0, aluminumOnly: true }
};

var DEFAULT_SETTINGS = {
  shopRate: 95,        // $/hr
  setupMinutes: 10,    // per line item
  handlingMinutes: 3,  // per part
  bendRate: 1.50,      // $/bend
  deburrRate: 0.75,    // $/part
  powderRate: 4.50,    // $/sq ft
  anodizeRate: 3.00,   // $/sq ft, aluminum only
  markup: 0.20,        // 20%
  rushMultiplier: 1.50 // x1.5
};

/* ------------------------- pure pricing --------------------------- */

/* Round to cents. The tiny epsilon counters binary float error so a
 * value like 1.005 (stored as 1.0049999999999999) rounds up to 1.01
 * the way a person doing the math would, instead of down to 1.00. */
function round2(n) { return Math.round((n + 1e-9) * 100) / 100; }

/* Effective price table: defaults merged with any user-edited prices
 * stored in settings (settings.materialPrices[materialKey][inches]). */
function effectiveMaterials(settings) {
  var out = {};
  Object.keys(MATERIALS).forEach(function (key) {
    var m = MATERIALS[key];
    out[key] = {
      label: m.label,
      isAluminum: m.isAluminum,
      cutRate: (settings && settings.cutRates && settings.cutRates[key] != null)
        ? settings.cutRates[key] : m.cutRate,
      thicknesses: m.thicknesses.map(function (t) {
        var p = t.price;
        if (settings && settings.materialPrices &&
            settings.materialPrices[key] && settings.materialPrices[key][t.inches] != null) {
          p = settings.materialPrices[key][t.inches];
        }
        return { inches: t.inches, label: t.label, price: p };
      })
    };
  });
  return out;
}

function thicknessPrice(materials, materialKey, inches) {
  var m = materials[materialKey];
  if (!m) return null;
  for (var i = 0; i < m.thicknesses.length; i++) {
    if (m.thicknesses[i].inches === inches) return m.thicknesses[i].price;
  }
  return null;
}

/* Validate one line item. Returns an array of error strings (empty = ok).
 * Finish/material compatibility is checked here: anodize on anything
 * that is not aluminum is an error, surfaced to the user. */
function validateItem(item, materials) {
  var errors = [];
  if (!item.name || !String(item.name).trim()) errors.push('Part name is required.');
  if (!materials[item.material]) errors.push('Choose a material.');
  if (!(item.length > 0)) errors.push('Length must be greater than 0.');
  if (!(item.width > 0)) errors.push('Width must be greater than 0.');
  if (!(item.qty > 0) || Math.floor(item.qty) !== item.qty) errors.push('Quantity must be a whole number greater than 0.');
  if (!(item.cutLength >= 0)) errors.push('Cut length must be 0 or more.');
  if (!(item.bends >= 0) || Math.floor(item.bends) !== item.bends) errors.push('Bends must be a whole number, 0 or more.');
  if (thicknessPrice(materials, item.material, item.thickness) == null) {
    errors.push('Choose a valid thickness for this material.');
  }
  var finish = FINISHES[item.finish];
  if (!finish) errors.push('Choose a finish.');
  else if (finish.aluminumOnly && materials[item.material] && !materials[item.material].isAluminum) {
    errors.push('Anodize is for aluminum only. ' + materials[item.material].label +
      ' cannot be anodized — pick deburr or powder coat instead.');
  }
  return errors;
}

/* Price one line item. Returns a breakdown object (all $ at cost,
 * before markup and rush — those apply at the quote level). */
function priceLineItem(item, settings, materials) {
  var mat = materials[item.material];
  var pricePerSqFt = thicknessPrice(materials, item.material, item.thickness);
  var areaPerPart = (item.length * item.width) / 144; // sq ft
  var totalArea = areaPerPart * item.qty;

  var material = totalArea * pricePerSqFt;
  var cutting = item.cutLength * mat.cutRate * item.qty;
  var bends = item.bends * settings.bendRate * item.qty;

  var finish = 0;
  if (item.finish === 'deburr') finish = settings.deburrRate * item.qty;
  else if (item.finish === 'powder') finish = settings.powderRate * totalArea;
  else if (item.finish === 'anodize') finish = settings.anodizeRate * totalArea;

  var laborMinutes = settings.setupMinutes + settings.handlingMinutes * item.qty;
  var labor = (laborMinutes / 60) * settings.shopRate;

  /* Round each cost to cents first, then sum the rounded values, so the
   * line total always equals the sum of the numbers shown in the table.
   * (Rounding the raw sum instead could leave the total 1 cent off the
   * visible components, e.g. 13.19 + 4.80 + 20.58 showing a 38.58 total.) */
  var r = {
    areaSqFt: round2(totalArea),
    material: round2(material),
    cutting: round2(cutting),
    bends: round2(bends),
    finish: round2(finish),
    labor: round2(labor)
  };
  r.subtotal = round2(r.material + r.cutting + r.bends + r.finish + r.labor);
  return r;
}

/* Price a whole quote. Returns per-item breakdowns plus quote totals. */
function priceQuote(items, settings, materials, rush) {
  var priced = items.map(function (item) {
    return { item: item, cost: priceLineItem(item, settings, materials) };
  });
  var subtotal = 0;
  priced.forEach(function (p) { subtotal += p.cost.subtotal; });
  subtotal = round2(subtotal);
  var markupAmount = round2(subtotal * settings.markup);
  var afterMarkup = round2(subtotal + markupAmount);
  var rushAmount = rush ? round2(afterMarkup * (settings.rushMultiplier - 1)) : 0;
  var total = round2(afterMarkup + rushAmount);
  return {
    lines: priced,
    subtotal: subtotal,
    markupAmount: markupAmount,
    markupRate: settings.markup,
    afterMarkup: afterMarkup,
    rush: !!rush,
    rushMultiplier: settings.rushMultiplier,
    rushAmount: rushAmount,
    total: total
  };
}

/* CSV helpers — quote fields so commas, quotes and newlines in part
 * names or customer names never break the file. */
function csvCell(value) {
  var s = String(value == null ? '' : value);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function quoteToCsv(quote, priced) {
  var rows = [];
  rows.push(['QuoteSheet quote', quote.name || '', quote.date || '', quote.customer || ''].map(csvCell).join(','));
  rows.push(['Part', 'Material', 'Thickness', 'Qty', 'Size (in)', 'Material $', 'Cutting $', 'Bends $', 'Finish $', 'Labor $', 'Line total $'].map(csvCell).join(','));
  priced.lines.forEach(function (p) {
    var it = p.item, c = p.cost;
    var mat = MATERIALS[it.material] ? MATERIALS[it.material].label : it.material;
    var thick = '';
    (MATERIALS[it.material] || { thicknesses: [] }).thicknesses.forEach(function (t) {
      if (t.inches === it.thickness) thick = t.label;
    });
    rows.push([
      it.name, mat, thick, it.qty, it.length + ' x ' + it.width,
      c.material.toFixed(2), c.cutting.toFixed(2), c.bends.toFixed(2),
      c.finish.toFixed(2), c.labor.toFixed(2), c.subtotal.toFixed(2)
    ].map(csvCell).join(','));
  });
  rows.push([]);
  rows.push(['Subtotal', '', '', '', '', '', '', '', '', '', priced.subtotal.toFixed(2)].map(csvCell).join(','));
  rows.push(['Markup (' + Math.round(priced.markupRate * 100) + '%)', '', '', '', '', '', '', '', '', '', priced.markupAmount.toFixed(2)].map(csvCell).join(','));
  if (priced.rush) {
    rows.push(['Rush (x' + priced.rushMultiplier + ')', '', '', '', '', '', '', '', '', '', priced.rushAmount.toFixed(2)].map(csvCell).join(','));
  }
  rows.push(['TOTAL', '', '', '', '', '', '', '', '', '', priced.total.toFixed(2)].map(csvCell).join(','));
  return rows.join('\n');
}

/* ------------------------- sample quote --------------------------- */

function sampleQuote() {
  return {
    name: 'Sample Quote — Bracket batch + bus bars',
    customer: '',
    date: new Date().toISOString().slice(0, 10),
    rush: false,
    items: [
      {
        id: 'sample-1', name: 'Mounting bracket', material: 'al5052', thickness: 0.063,
        length: 4, width: 2, qty: 50, cutLength: 12, bends: 2, finish: 'deburr'
      },
      {
        id: 'sample-2', name: 'Copper bus bar', material: 'cu110', thickness: 0.125,
        length: 12, width: 2, qty: 10, cutLength: 28, bends: 0, finish: 'none'
      }
    ]
  };
}

/* ------------------------- storage (browser) ---------------------- */

var LS_SETTINGS = 'quotesheet.settings.v1';
var LS_QUOTES = 'quotesheet.quotes.v1';
var LS_CURRENT = 'quotesheet.current.v1';

function loadSettings() {
  try {
    var raw = localStorage.getItem(LS_SETTINGS);
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    var s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || Array.isArray(s)) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    var out = Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), s);
    return out;
  } catch (e) {
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }
}
function saveSettings(s) { try { localStorage.setItem(LS_SETTINGS, JSON.stringify(s)); } catch (e) {} }

function loadSavedQuotes() {
  try {
    var parsed = JSON.parse(localStorage.getItem(LS_QUOTES) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}
function saveSavedQuotes(list) { try { localStorage.setItem(LS_QUOTES, JSON.stringify(list)); } catch (e) {} }

function loadCurrent() {
  try {
    var raw = localStorage.getItem(LS_CURRENT);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items)) return parsed;
    }
  } catch (e) {}
  return sampleQuote();
}
function saveCurrent(q) { try { localStorage.setItem(LS_CURRENT, JSON.stringify(q)); } catch (e) {} }

function uid() { return 'q' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

/* Node export for the smoke test. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MATERIALS: MATERIALS, FINISHES: FINISHES, DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    effectiveMaterials: effectiveMaterials, validateItem: validateItem,
    priceLineItem: priceLineItem, priceQuote: priceQuote,
    csvCell: csvCell, quoteToCsv: quoteToCsv, sampleQuote: sampleQuote, round2: round2
  };
}

/* ------------------------- browser UI ----------------------------- */
if (typeof document !== 'undefined') {
  var settings = loadSettings();
  var materials = effectiveMaterials(settings);
  var current = loadCurrent();
  var savedQuotes = loadSavedQuotes();
  var editingId = null;

  var $ = function (id) { return document.getElementById(id); };

  function money(n) {
    return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function thicknessLabel(key, inches) {
    var t = (MATERIALS[key] || { thicknesses: [] }).thicknesses.filter(function (x) { return x.inches === inches; })[0];
    return t ? t.label : inches + '"';
  }

  /* ----- navigation ----- */
  var TITLES = { builder: 'Quote Builder', saved: 'Saved Quotes', settings: 'Pricing Settings' };
  document.querySelectorAll('.nav-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
      $('view-' + btn.dataset.view).classList.add('active');
      $('viewTitle').textContent = TITLES[btn.dataset.view];
      if (btn.dataset.view === 'saved') renderSaved();
      if (btn.dataset.view === 'settings') renderSettings();
    });
  });

  /* ----- form population ----- */
  function fillMaterialSelect() {
    var sel = $('itemMaterial');
    sel.innerHTML = '';
    Object.keys(MATERIALS).forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key; opt.textContent = MATERIALS[key].label;
      sel.appendChild(opt);
    });
  }
  function fillThicknessSelect() {
    var key = $('itemMaterial').value;
    var sel = $('itemThickness');
    sel.innerHTML = '';
    materials[key].thicknesses.forEach(function (t) {
      var opt = document.createElement('option');
      opt.value = t.inches; opt.textContent = t.label + ' — ' + money(t.price) + '/sq ft';
      sel.appendChild(opt);
    });
  }
  $('itemMaterial').addEventListener('change', fillThicknessSelect);

  function readItemForm() {
    return {
      id: editingId || uid(),
      name: $('itemName').value.trim(),
      material: $('itemMaterial').value,
      thickness: parseFloat($('itemThickness').value),
      length: parseFloat($('itemLength').value),
      width: parseFloat($('itemWidth').value),
      qty: parseInt($('itemQty').value, 10),
      cutLength: parseFloat($('itemCutLength').value),
      bends: parseInt($('itemBends').value, 10),
      finish: $('itemFinish').value
    };
  }
  function fillItemForm(item) {
    $('itemName').value = item.name;
    $('itemMaterial').value = item.material;
    fillThicknessSelect();
    $('itemThickness').value = String(item.thickness);
    $('itemLength').value = item.length;
    $('itemWidth').value = item.width;
    $('itemQty').value = item.qty;
    $('itemCutLength').value = item.cutLength;
    $('itemBends').value = item.bends;
    $('itemFinish').value = item.finish;
  }
  function clearItemForm() {
    editingId = null;
    $('itemForm').reset();
    $('itemQty').value = 1;
    $('itemBends').value = 0;
    $('itemFinish').value = 'none';
    $('addItemBtn').textContent = '+ Add line item';
    $('cancelEditBtn').hidden = true;
    $('itemError').textContent = '';
    fillThicknessSelect();
  }

  /* ----- rendering ----- */
  function currentPriced() {
    return priceQuote(current.items, settings, materials, current.rush);
  }

  function renderAll() {
    $('quoteName').value = current.name || '';
    $('customerName').value = current.customer || '';
    $('quoteDate').value = current.date || '';
    $('rushToggle').checked = !!current.rush;
    $('rushNote').textContent = current.rush
      ? '(x' + settings.rushMultiplier + ' applied to the marked-up total)'
      : '(x' + settings.rushMultiplier + ' when checked)';
    var priced = currentPriced();
    var body = $('itemsBody');
    body.innerHTML = '';
    priced.lines.forEach(function (p) {
      var it = p.item, c = p.cost;
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' + esc(it.name) + '<br><span class="muted">' + esc(it.length) + ' x ' + esc(it.width) +
        ' in, ' + esc(it.cutLength) + ' in cut, ' + esc(it.bends) + ' bend(s), ' +
        esc(FINISHES[it.finish].label) + '</span></td>' +
        '<td>' + esc(materials[it.material].label) + '<br><span class="muted">' +
        esc(thicknessLabel(it.material, it.thickness)) + '</span></td>' +
        '<td class="num">' + it.qty + '</td>' +
        '<td class="num">' + money(c.material) + '</td>' +
        '<td class="num">' + money(c.cutting) + '</td>' +
        '<td class="num">' + money(c.bends) + '</td>' +
        '<td class="num">' + money(c.finish) + '</td>' +
        '<td class="num">' + money(c.labor) + '</td>' +
        '<td class="num"><strong>' + money(c.subtotal) + '</strong></td>' +
        '<td><button type="button" class="small" data-edit="' + it.id + '">Edit</button> ' +
        '<button type="button" class="small danger" data-del="' + it.id + '">Delete</button></td>';
      body.appendChild(tr);
    });
    $('itemsEmpty').hidden = current.items.length > 0;
    $('summaryBox').innerHTML =
      '<dt>Subtotal (at cost)</dt><dd>' + money(priced.subtotal) + '</dd>' +
      '<dt>Markup (' + Math.round(priced.markupRate * 100) + '%)</dt><dd>' + money(priced.markupAmount) + '</dd>' +
      (priced.rush
        ? '<dt>Rush (x' + priced.rushMultiplier + ')</dt><dd>' + money(priced.rushAmount) + '</dd>'
        : '') +
      '<dt>Total</dt><dd class="total">' + money(priced.total) + '</dd>';
    $('savedBadge').textContent = savedQuotes.length ? String(savedQuotes.length) : '';
  }

  function renderSaved() {
    var body = $('savedBody');
    body.innerHTML = '';
    savedQuotes.forEach(function (q) {
      var priced = priceQuote(q.items, settings, materials, q.rush);
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' + esc(q.name) + '</td><td>' + esc(q.customer || '—') + '</td>' +
        '<td>' + esc(q.date || '—') + '</td>' +
        '<td class="num">' + q.items.length + '</td>' +
        '<td class="num"><strong>' + money(priced.total) + '</strong></td>' +
        '<td><button type="button" class="small primary" data-load="' + q.id + '">Load</button> ' +
        '<button type="button" class="small danger" data-delq="' + q.id + '">Delete</button></td>';
      body.appendChild(tr);
    });
    $('savedEmpty').hidden = savedQuotes.length > 0;
  }

  /* ----- item add / edit / delete ----- */
  $('itemForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var item = readItemForm();
    var errors = validateItem(item, materials);
    if (errors.length) { $('itemError').textContent = errors.join(' '); return; }
    $('itemError').textContent = '';
    if (editingId) {
      var idx = current.items.findIndex(function (x) { return x.id === editingId; });
      if (idx >= 0) current.items[idx] = item;
    } else {
      current.items.push(item);
    }
    saveCurrent(current);
    clearItemForm();
    renderAll();
  });
  $('cancelEditBtn').addEventListener('click', clearItemForm);

  $('itemsBody').addEventListener('click', function (e) {
    var editId = e.target.getAttribute('data-edit');
    var delId = e.target.getAttribute('data-del');
    if (editId) {
      var item = current.items.filter(function (x) { return x.id === editId; })[0];
      if (!item) return;
      editingId = editId;
      fillItemForm(item);
      $('addItemBtn').textContent = 'Save changes';
      $('cancelEditBtn').hidden = false;
      $('itemError').textContent = '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (delId) {
      current.items = current.items.filter(function (x) { return x.id !== delId; });
      saveCurrent(current);
      renderAll();
    }
  });

  /* ----- quote header fields ----- */
  ['quoteName', 'customerName', 'quoteDate'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      current.name = $('quoteName').value.trim();
      current.customer = $('customerName').value.trim();
      current.date = $('quoteDate').value;
      saveCurrent(current);
    });
  });
  $('rushToggle').addEventListener('change', function () {
    current.rush = $('rushToggle').checked;
    saveCurrent(current);
    renderAll();
  });

  /* ----- top actions ----- */
  $('saveQuoteBtn').addEventListener('click', function () {
    current.name = $('quoteName').value.trim() || 'Untitled quote';
    current.customer = $('customerName').value.trim();
    current.date = $('quoteDate').value;
    if (!current.items.length) { alert('Add at least one line item before saving.'); return; }
    var copy = JSON.parse(JSON.stringify(current));
    copy.id = uid();
    copy.savedAt = new Date().toISOString();
    savedQuotes.push(copy);
    saveSavedQuotes(savedQuotes);
    saveCurrent(current);
    renderAll();
    alert('Quote saved.');
  });
  $('newQuoteBtn').addEventListener('click', function () {
    if (current.items.length && !confirm('Start a new quote? The current one is kept in this browser until you save it.')) return;
    current = { name: '', customer: '', date: new Date().toISOString().slice(0, 10), rush: false, items: [] };
    saveCurrent(current);
    clearItemForm();
    renderAll();
  });
  $('exportCsvBtn').addEventListener('click', function () {
    if (!current.items.length) { alert('Nothing to export yet.'); return; }
    var priced = currentPriced();
    var csv = quoteToCsv(current, priced);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (current.name || 'quote').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  $('printBtn').addEventListener('click', function () { window.print(); });

  $('savedBody').addEventListener('click', function (e) {
    var loadId = e.target.getAttribute('data-load');
    var delId = e.target.getAttribute('data-delq');
    if (loadId) {
      var q = savedQuotes.filter(function (x) { return x.id === loadId; })[0];
      if (!q) return;
      current = JSON.parse(JSON.stringify(q));
      delete current.id; delete current.savedAt;
      saveCurrent(current);
      clearItemForm();
      renderAll();
      document.querySelector('.nav-btn[data-view="builder"]').click();
    } else if (delId) {
      if (!confirm('Delete this saved quote?')) return;
      savedQuotes = savedQuotes.filter(function (x) { return x.id !== delId; });
      saveSavedQuotes(savedQuotes);
      renderSaved();
      renderAll();
    }
  });

  /* ----- settings ----- */
  function renderSettings() {
    $('setShopRate').value = settings.shopRate;
    $('setSetupMin').value = settings.setupMinutes;
    $('setHandlingMin').value = settings.handlingMinutes;
    $('setBendRate').value = settings.bendRate;
    $('setDeburrRate').value = settings.deburrRate;
    $('setPowderRate').value = settings.powderRate;
    $('setAnodizeRate').value = settings.anodizeRate;
    $('setMarkup').value = Math.round(settings.markup * 100);
    $('setRush').value = settings.rushMultiplier;
    var cutForm = $('cutRatesForm');
    cutForm.innerHTML = '';
    Object.keys(MATERIALS).forEach(function (key) {
      var div = document.createElement('div');
      div.className = 'field';
      var rate = (settings.cutRates && settings.cutRates[key] != null) ? settings.cutRates[key] : MATERIALS[key].cutRate;
      div.innerHTML = '<label>' + esc(MATERIALS[key].label) + '</label>' +
        '<input type="number" min="0" step="0.01" data-cut="' + key + '" value="' + rate + '">';
      cutForm.appendChild(div);
    });
    var wrap = $('priceTables');
    wrap.innerHTML = '';
    Object.keys(MATERIALS).forEach(function (key) {
      var mat = materials[key];
      var h = document.createElement('h3');
      h.textContent = mat.label;
      wrap.appendChild(h);
      var table = document.createElement('table');
      table.className = 'table price-table';
      table.innerHTML = '<thead><tr><th>Thickness</th><th class="num">Price ($/sq ft)</th></tr></thead>';
      var tbody = document.createElement('tbody');
      mat.thicknesses.forEach(function (t) {
        var tr = document.createElement('tr');
        tr.innerHTML = '<td>' + esc(t.label) + '</td>' +
          '<td class="num"><input type="number" min="0" step="0.05" data-price-mat="' + key +
          '" data-price-in="' + t.inches + '" value="' + t.price + '"></td>';
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
    });
    $('settingsError').textContent = '';
  }

  $('saveSettingsBtn').addEventListener('click', function () {
    var num = function (id) { var v = parseFloat($(id).value); return isNaN(v) ? null : v; };
    var vals = {
      shopRate: num('setShopRate'), setupMinutes: num('setSetupMin'),
      handlingMinutes: num('setHandlingMin'), bendRate: num('setBendRate'),
      deburrRate: num('setDeburrRate'), powderRate: num('setPowderRate'),
      anodizeRate: num('setAnodizeRate'), markupPct: num('setMarkup'),
      rushMultiplier: num('setRush')
    };
    for (var k in vals) {
      if (vals[k] == null || vals[k] < 0) { $('settingsError').textContent = 'All rates must be numbers 0 or greater.'; return; }
    }
    if (vals.rushMultiplier < 1) { $('settingsError').textContent = 'Rush multiplier must be 1 or more.'; return; }
    settings.shopRate = vals.shopRate;
    settings.setupMinutes = vals.setupMinutes;
    settings.handlingMinutes = vals.handlingMinutes;
    settings.bendRate = vals.bendRate;
    settings.deburrRate = vals.deburrRate;
    settings.powderRate = vals.powderRate;
    settings.anodizeRate = vals.anodizeRate;
    settings.markup = vals.markupPct / 100;
    settings.rushMultiplier = vals.rushMultiplier;
    settings.cutRates = {};
    document.querySelectorAll('[data-cut]').forEach(function (el) {
      var v = parseFloat(el.value);
      if (!isNaN(v) && v >= 0) settings.cutRates[el.getAttribute('data-cut')] = v;
    });
    settings.materialPrices = {};
    document.querySelectorAll('[data-price-mat]').forEach(function (el) {
      var v = parseFloat(el.value);
      if (isNaN(v) || v < 0) return;
      var mat = el.getAttribute('data-price-mat');
      if (!settings.materialPrices[mat]) settings.materialPrices[mat] = {};
      settings.materialPrices[mat][el.getAttribute('data-price-in')] = v;
    });
    saveSettings(settings);
    materials = effectiveMaterials(settings);
    fillThicknessSelect();
    renderAll();
    $('settingsError').textContent = 'Settings saved. New quotes use these rates.';
  });
  $('resetSettingsBtn').addEventListener('click', function () {
    if (!confirm('Reset all rates and material prices to the defaults?')) return;
    settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    saveSettings(settings);
    materials = effectiveMaterials(settings);
    fillThicknessSelect();
    renderSettings();
    renderAll();
  });

  /* ----- init ----- */
  fillMaterialSelect();
  fillThicknessSelect();
  if (!current.date) current.date = new Date().toISOString().slice(0, 10);
  renderAll();
}
