"use strict";

const files = {
  points: "fasilitas_olahraga.geojson",
  counts: "jumlah_fasilitas.geojson",
  coverage: "buffer_500m.geojson",
  colors: "kategori_warna.json",
  classes: "kelas_jumlah.json",
  heat: "heatmap_bounds.json",
  stats: "statistik.json",
  population: "penduduk_bps_2024.json",
};

const sportIcons = {
  "Badminton": "◇", "Basket": "◉", "Futsal": "⬟", "Gym": "↔",
  "Kolam Renang": "≈", "Multisport": "+", "Sepak Bola": "✦", "Tenis": "◒",
};

const $ = (id) => document.getElementById(id);
const format = new Intl.NumberFormat("id-ID");
const decimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const medanClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const localFile = location.protocol === "file:";
const densityClasses = [
  [0, "0 · belum tercatat", "#f1f5ef"],
  [.25, ">0 hingga 0,25", "#bdddb8"],
  [.5, ">0,25 hingga 0,50", "#75b881"],
  [1, ">0,50 hingga 1,00", "#439263"],
  [Infinity, ">1,00", "#195641"],
];

function element(tag, className = "", content = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = content;
  return el;
}

async function loadData() {
  if (localFile) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./data/local-data.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    if (!window.SPORTMAP_DATA) throw new Error("Data lokal kosong");
    return window.SPORTMAP_DATA;
  }
  const entries = await Promise.all(Object.entries(files).map(async ([key, filename]) => {
    const response = await fetch(`./data/${filename}`);
    if (!response.ok) throw new Error(`${filename}: ${response.status}`);
    return [key, await response.json()];
  }));
  return Object.fromEntries(entries);
}

function photoSource(value) {
  if (!value) return null;
  if (/^(\.\/)?assets\/images\/[\w.-]+\.(jpe?g|png|webp|avif)$/i.test(value)) {
    return { link: value, image: value, local: true };
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "drive.google.com") return null;
    const driveId = url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || url.searchParams.get("id");
    if (!driveId || !/^[\w-]+$/.test(driveId)) return null;
    const image = new URL("https://drive.google.com/thumbnail");
    image.searchParams.set("id", driveId);
    image.searchParams.set("sz", "w900");
    const resourceKey = url.searchParams.get("resourcekey");
    if (resourceKey) image.searchParams.set("resourcekey", resourceKey);
    return { link: url.href, image: image.href, local: false };
  } catch {
    return null;
  }
}

function photoBlock(facility, { autoLoad = false, onResize = () => {} } = {}) {
  const block = element("div", "photo-area");
  const original = photoSource(facility.foto);
  const source = photoSource(facility.foto_lokal) || original;
  if (!source) {
    block.append(element("p", "photo-message", "Foto belum tersedia."));
    return block;
  }

  const link = element("a", "", source.local ? "Buka foto" : "Buka di Google Drive");
  link.href = source.link;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const preview = element("button", "photo-trigger", "Lihat foto");
  preview.type = "button";
  const media = element("div");
  const message = element("p", "photo-message");
  message.setAttribute("role", "status");
  block.append(media, preview, link, message);

  function loadImage() {
    const image = element("img");
    image.alt = `Foto ${facility.nama}`;
    image.hidden = true;
    image.referrerPolicy = "no-referrer";
    preview.hidden = true;
    message.textContent = "Memuat foto…";
    image.addEventListener("load", () => {
      image.hidden = false;
      message.textContent = "";
      onResize();
    }, { once: true });
    image.addEventListener("error", () => {
      image.remove();
      message.textContent = source.local ? "Foto lokal tidak bisa dimuat." : "Pratinjau Drive tidak tersedia. Buka tautan Drive untuk memeriksa akses.";
      if (source.local && original && !original.local) {
        link.href = original.link;
        link.textContent = "Buka di Google Drive";
      } else if (!source.local) {
        preview.textContent = "Coba lagi";
        preview.hidden = false;
      }
      onResize();
    }, { once: true });
    media.replaceChildren(image);
    image.src = source.image;
  }

  preview.addEventListener("click", loadImage);
  if (source.local && autoLoad) loadImage();
  return block;
}

function facilityFields(facility) {
  const hours = facility.jam_buka && facility.jam_tutup
    ? `${facility.jam_buka} – ${facility.jam_tutup}${facility.jam_buka === facility.jam_tutup ? " (perlu konfirmasi)" : ""}`
    : [
        facility.jam_buka && `Buka ${facility.jam_buka}`,
        facility.jam_tutup && `Tutup ${facility.jam_tutup}`,
      ].filter(Boolean).join(" · ");
  const fields = element("dl", "detail-fields");
  Object.entries({
    Alamat: facility.alamat,
    "Kecamatan (menurut peta)": facility.kecamatan,
    ...(facility.validasi === "Periksa Kecamatan" && facility.kecamatan_survei
      ? { "Kecamatan (isian survei)": facility.kecamatan_survei } : {}),
    Tipe: facility.tipe,
    Akses: facility.akses,
    "Harga sewa": facility.harga_sewa,
    "Jam operasional": hours,
  }).forEach(([label, value]) => {
    const row = element("div");
    row.append(element("dt", "", label), element("dd", "", value || "Belum tercatat"));
    fields.append(row);
  });
  return fields;
}

function routeLink(facility) {
  const link = element("a", "route-link", "Rute ke sini");
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  const coordinates = `${facility.latitude},${facility.longitude}`;
  const destination = [facility.nama_google_maps, facility.alamat_google_maps, "Medan"].filter(Boolean).join(", ");
  url.searchParams.set("destination", facility.nama_google_maps ? destination : coordinates);
  if (facility.google_maps_place_id) {
    url.searchParams.set("destination_place_id", facility.google_maps_place_id);
  }
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function locationNote(facility) {
  return facility.validasi && facility.validasi !== "Sesuai"
    ? [element("p", "location-note", facility.google_maps_place_id
      ? "Kecamatan pada batas studi berbeda dari isian survei." : "Lokasi perlu dicek.")] : [];
}

function exactPinLink(facility) {
  const link = element("a", "route-link", "Lihat pin di Google Maps");
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", `${facility.latitude},${facility.longitude}`);
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function openDetail(facility) {
  $("detail-title").textContent = facility.nama;
  const body = $("detail-body");
  body.replaceChildren(
    element("p", "detail-meta", facility.kategori),
    ...locationNote(facility),
    facilityFields(facility),
    routeLink(facility),
    exactPinLink(facility),
    photoBlock(facility, { autoLoad: true })
  );
  if (facility.catatan_validasi) {
    body.append(element("p", "detail-note", "Detail survei untuk fasilitas ini masih perlu dikonfirmasi."));
  }
  $("detail-dialog").showModal();
}

function facilityPopup(facility, onResize) {
  const frame = element("div", "map-popup");
  const detail = element("button", "primary", "Lihat detail");
  detail.type = "button";
  detail.addEventListener("click", () => openDetail(facility));
  frame.append(
    element("h3", "", facility.nama),
    element("p", "", facility.kategori),
    element("p", "", `Kecamatan (menurut peta): ${facility.kecamatan}`),
    element("p", "", facility.alamat || "Alamat belum tercatat"),
    ...locationNote(facility),
    detail,
    routeLink(facility),
    photoBlock(facility, { onResize })
  );
  return frame;
}

function renderSummary(data, facilities, categories) {
  const districtTotal = data.counts.features.length;
  const validDistricts = new Set(facilities.map((facility) => facility.kecamatan)).size;
  const counts = new Map(categories.map((name) => [name, 0]));
  facilities.forEach(({ kategori }) => counts.set(kategori, counts.get(kategori) + 1));
  const categoryRows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"));
  const max = categoryRows[0]?.[1] || 1;
  const stats = { total: facilities.length, categories: categories.length, districts: `${validDistricts}/${districtTotal}` };

  for (const [key, value] of Object.entries(stats)) {
    document.querySelector(`[data-stat="${key}"]`).textContent = value;
  }
  $("report-note").textContent = `Dari ${data.stats.survei_awal} respons survei, ${facilities.length} titik masuk batas studi dan dipakai dalam analisis.`;
  $("sample-note-text").textContent = `${facilities.length} fasilitas tercatat di ${validDistricts} dari ${districtTotal} kecamatan. Angka 0 berarti survei ini belum mencatat fasilitas di kecamatan tersebut.`;
  $("coverage-summary").textContent = `${decimal.format(data.stats.luas_jangkauan_km2)} km² dari ${decimal.format(data.stats.luas_studi_km2)} km² (${decimal.format(data.stats.jangkauan_persen)}%) berada dalam radius lurus 500 m dari fasilitas yang tercatat.`;
  const districts = data.counts.features.map(({ properties }) => properties)
    .sort((a, b) => Number(a.jumlah > 0) - Number(b.jumlah > 0) || a.jangkauan_persen - b.jangkauan_persen || a.kecamatan.localeCompare(b.kecamatan, "id"));
  const priorities = districts.filter(({ jumlah }) => jumlah === 0).map(({ kecamatan }) => kecamatan);
  $("survey-priority").textContent = priorities.length
    ? `Prioritas survei lanjutan: ${priorities.join(", ")}. Urutan mengikuti cakupan area terendah di antara kecamatan tanpa titik tercatat.`
    : "Survei ini mencatat fasilitas di setiap kecamatan.";
  $("district-stats").replaceChildren(...districts.map((district) => {
    const row = element("tr");
    const name = element("th", "", district.kecamatan);
    name.scope = "row";
    row.append(name, ...[
      district.jumlah, decimal.format(district.kepadatan_km2),
      decimal.format(10000 * district.jumlah / data.population.penduduk[district.kecamatan]),
      `${decimal.format(district.jangkauan_persen)}%`, decimal.format(district.luar_radius_km2),
    ].map((value) => element("td", "", value)));
    return row;
  }));
  for (const [name, count] of categoryRows) {
    const row = element("li");
    const bar = element("span", "bar");
    const fill = element("i");
    bar.setAttribute("aria-hidden", "true");
    fill.style.setProperty("--swatch", data.colors[name]);
    fill.style.setProperty("--width", `${(count / max) * 100}%`);
    bar.append(fill);
    row.append(element("span", "", name), bar, element("strong", "", format.format(count)));
    $("category-chart").append(row);
  }
}

function renderLegend(mode, data, categories, radius) {
  const content = $("legend-content");
  content.replaceChildren();
  const legend = {
    points: ["Jenis olahraga", categories.map((name) => [name, data.colors[name]])],
    counts: ["Fasilitas per kecamatan", data.classes.map(({ label, color }) => [label === "0" ? "0 · belum tercatat" : label, color])],
    density: ["Fasilitas tercatat per km²", densityClasses.map(([, label, color]) => [label, color])],
    coverage: ["Jangkauan fasilitas", [[`Jarak lurus ${format.format(radius)} m`, "#529acc"], ["Batas kecamatan", "#c0d2c3"]]],
    heat: ["Konsentrasi titik survei", []],
  };
  const [title, items] = legend[mode];
  $("legend-title").textContent = title;

  if (mode === "heat") {
    const gradient = element("div", "heat-scale");
    gradient.style.background = `linear-gradient(to right, ${data.heat.colors.join(",")})`;
    const labels = element("div", "scale-labels");
    labels.append(element("span", "", "Rendah"), element("span", "", "Tinggi"));
    content.append(gradient, labels);
    return;
  }

  const list = element("ul", mode === "points" ? "categories" : "");
  items.forEach(([label, color]) => {
    const item = element("li");
    const swatch = element("span", mode === "points" ? "swatch round" : "swatch");
    swatch.style.setProperty("--swatch", color);
    item.append(swatch, document.createTextNode(label));
    list.append(item);
  });
  content.append(list);
}

function normalize(text) {
  return text.toLocaleLowerCase("id").replace(/[^\p{L}\p{N}]/gu, "");
}

function isOpenAt(facility, time) {
  const { jam_buka: open, jam_tutup: close } = facility;
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!clock.test(open) || !clock.test(close) || open === close) return false;
  return open < close ? time >= open && time < close : time >= open || time < close;
}

function start(data) {
  const map = L.map("map", { zoomControl: false, minZoom: 9, maxZoom: 19, zoomSnap: 0.25 });
  const mapNode = $("map");
  const mapStatus = $("map-status");
  const basemap = $("basemap");
  const directory = $("directory");
  const legend = $("legend");
  const narrowScreen = matchMedia("(max-width: 980px)");
  const smallScreen = matchMedia("(max-width: 650px)");
  const facilities = data.points.features.map((feature) => feature.properties);
  const categories = [...new Set(facilities.map(({ kategori }) => kategori))].sort((a, b) => a.localeCompare(b, "id"));
  const districtNames = data.counts.features.map(({ properties }) => properties.kecamatan).sort((a, b) => a.localeCompare(b, "id"));
  const radius = data.coverage.features[0].properties.radius_m;
  const search = $("search");
  const sport = $("sport");
  const district = $("district");
  const type = $("facility-type");
  const priceUnit = $("price-unit");
  const priceMin = $("price-min");
  const priceMax = $("price-max");
  const openNow = $("open-now");
  const filters = { q: search, sport, district, type, unit: priceUnit, min: priceMin, max: priceMax, open: openNow };
  const actionStatus = $("action-status");
  const buttons = [...document.querySelectorAll("[data-mode]")];
  const markerLookup = new Map();
  const markers = L.layerGroup();
  let mode;
  let selectedId;
  let shownCount = 0;
  let visibleIds = new Set();
  let tileLoaded = false;
  let locationLayer;

  const captions = {
    points: () => `${shownCount} dari ${facilities.length} fasilitas survei ditampilkan.`,
    counts: () => "Jumlah titik survei per kecamatan dari Count Points in Polygon QGIS.",
    density: () => "Jumlah fasilitas tercatat per km² berdasarkan luas kecamatan pada batas studi.",
    coverage: () => `Buffer ${format.format(radius)} m dari titik survei, digabung dan dipotong pada batas Kota Medan.`,
    heat: () => `Konsentrasi relatif titik survei. Radius ${format.format(data.heat.radius_m)} m dengan piksel ${format.format(data.heat.pixel_m)} m.`,
  };

  const outlineStyle = () => ({
    color: "#587969", weight: 1.15, opacity: .85, fillColor: "#f1f6ec",
    fillOpacity: tileLoaded ? 0 : mode === "heat" || mode === "coverage" ? .12 : .87,
  });
  const outline = L.geoJSON(data.counts, { interactive: false, style: outlineStyle });
  const labels = L.layerGroup();
  outline.eachLayer((layer) => {
    const name = layer.feature.properties.kecamatan.replace(/^Medan /, "");
    labels.addLayer(L.tooltip({ permanent: true, direction: "center", className: "district-name" })
      .setLatLng(layer.getBounds().getCenter()).setContent(element("span", "", name)));
  });
  const coverage = L.geoJSON(data.coverage, {
    interactive: false,
    style: { color: "#397eba", fillColor: "#529acc", weight: 1.2, fillOpacity: .43 },
  });
  const countStyle = ({ properties }) => ({
    color: "#557363", weight: 1.05, fillOpacity: tileLoaded ? .72 : .94,
    fillColor: mode === "density"
      ? densityClasses.find(([max]) => properties.kepadatan_km2 <= max)?.[2]
      : data.classes.find(({ min, max }) => properties.jumlah >= min && properties.jumlah <= max)?.color || "#edf4eb",
  });
  const counts = L.geoJSON(data.counts, {
    style: countStyle,
    onEachFeature: ({ properties }, layer) => {
      const box = element("div", "map-popup");
      box.append(
        element("h3", "", properties.kecamatan),
        element("p", "", properties.jumlah ? `${properties.jumlah} fasilitas tercatat` : "0 fasilitas tercatat"),
        element("p", "", `${decimal.format(properties.kepadatan_km2)} fasilitas tercatat per km²`),
        element("p", "", `${decimal.format(properties.jangkauan_persen)}% luas dalam radius ${radius} m`),
      );
      const browse = element("button", "primary", "Tampilkan daftar");
      browse.type = "button";
      browse.addEventListener("click", () => {
        clearFilters();
        district.value = properties.kecamatan;
        switchMode("points");
        directory.open = true;
        updateResults();
        search.focus({ preventScroll: true });
        if (narrowScreen.matches) directory.scrollIntoView({ block: "start" });
      });
      box.append(browse);
      function openFromKeyboard(event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        layer.openPopup();
      }
      // Leaflet 1.x paths are not keyboard-focusable by default.
      layer.on("add", () => {
        const path = layer.getElement();
        path.setAttribute("tabindex", "0");
        path.setAttribute("role", "button");
        path.setAttribute("aria-label", `${properties.kecamatan}, ${properties.jumlah} fasilitas tercatat`);
        L.DomEvent.on(path, "keydown", openFromKeyboard);
      });
      layer.bindPopup(box);
    },
  });
  const heat = L.imageOverlay(`./${data.heat.image}`, data.heat.bounds, {
    opacity: .85, interactive: false, alt: "Konsentrasi relatif fasilitas survei",
  });
  const modes = {
    points: L.layerGroup([outline, markers]),
    counts: L.layerGroup([counts]),
    density: L.layerGroup([counts]),
    coverage: L.layerGroup([outline, coverage, markers]),
    heat: L.layerGroup([outline, heat]),
  };
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  });

  function syncTileStyle() {
    mapNode.classList.toggle("tiles-visible", tileLoaded);
    mapNode.classList.toggle("map-overview", map.getZoom() < 12.5);
    outline.setStyle(outlineStyle);
    counts.setStyle(countStyle);
    if ((!tileLoaded || mode === "counts" || mode === "density") && map.getZoom() >= 10.5) labels.addTo(map);
    else labels.remove();
  }

  tiles.on("tileload", () => {
    if (tileLoaded) return;
    tileLoaded = true;
    mapStatus.hidden = true;
    syncTileStyle();
  });
  tiles.on("tileerror", () => {
    if (tileLoaded) return;
    mapStatus.textContent = "Peta jalan belum tersedia. Data survei tetap tampil.";
    mapStatus.hidden = false;
  });

  function setBasemap() {
    if (basemap.value === "osm") {
      tiles.addTo(map);
    } else {
      tiles.remove();
      tileLoaded = false;
      mapStatus.hidden = true;
      syncTileStyle();
    }
  }

  function highlight(id) {
    selectedId = id;
    for (const [key, marker] of markerLookup) {
      marker.getElement()?.classList.toggle("is-selected", key === id);
    }
    for (const button of $("results").querySelectorAll(".result")) {
      if (button.dataset.id === id) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
  }

  for (const feature of data.points.features) {
    const facility = feature.properties;
    const glyph = element("span", "", sportIcons[facility.kategori] || "•");
    glyph.setAttribute("aria-hidden", "true");
    glyph.style.setProperty("--marker", data.colors[facility.kategori]);
    const icon = L.divIcon({ className: "sport-marker", html: glyph, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -12] });
    const marker = L.marker(L.GeoJSON.coordsToLatLng(feature.geometry.coordinates), {
      icon, title: facility.nama, riseOnHover: true,
    });
    marker.on("add", () => {
      const node = marker.getElement();
      node.setAttribute("role", "button");
      node.setAttribute("aria-label", `${facility.nama}, ${facility.kategori}`);
      L.DomEvent.on(node, "keydown", (event) => {
        if (event.key === " ") {
          event.preventDefault();
          marker.openPopup();
        }
      });
    });
    let popupContent;
    marker.bindPopup(() => {
      popupContent ||= facilityPopup(facility, () => {
        if (marker.isPopupOpen()) marker.getPopup().update();
      });
      return popupContent;
    }, { maxWidth: 270, maxHeight: 290 });
    marker.on("popupopen", () => highlight(facility.id));
    marker.on("popupclose", () => {
      if (selectedId === facility.id) highlight(undefined);
    });
    markerLookup.set(facility.id, marker);
  }

  function switchMode(next) {
    if (next === mode) return;
    map.closePopup();
    if (mode) modes[mode].remove();
    mode = next;
    modes[next].addTo(map);
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    renderLegend(mode, data, categories, radius);
    $("map-caption").textContent = captions[mode]();
    syncTileStyle();
  }

  function showFacility(facility) {
    if (mode !== "points" && mode !== "coverage") switchMode("points");
    const marker = markerLookup.get(facility.id);
    if (narrowScreen.matches) mapNode.scrollIntoView({ block: "center" });
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 14), { animate: false });
    marker.openPopup();
  }

  function updateResults() {
    const query = normalize(search.value);
    const time = medanClock.format(new Date());
    const usePrice = priceUnit.value && (priceMin.value !== "" || priceMax.value !== "");
    const low = priceMin.valueAsNumber;
    const high = priceMax.valueAsNumber;
    const validRange = Number.isNaN(low) || Number.isNaN(high) || low <= high;
    priceMax.setCustomValidity(validRange ? "" : "Harga maksimum harus lebih besar atau sama dengan harga minimum.");
    priceMin.disabled = priceMax.disabled = !priceUnit.value;
    const found = facilities.filter((facility) =>
      normalize(facility.nama).includes(query)
      && (!sport.value || sport.value === facility.kategori)
      && (!district.value || district.value === facility.kecamatan)
      && (!type.value || type.value === facility.tipe)
      && (!openNow.checked || isOpenAt(facility, time))
      && (!priceUnit.value || priceUnit.value === facility.satuan_harga)
      && (!usePrice || (validRange && facility.harga_min != null && facility.harga_max != null
        && (Number.isNaN(low) || facility.harga_max >= low)
        && (Number.isNaN(high) || facility.harga_min <= high)))
    ).sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    visibleIds = new Set(found.map(({ id }) => id));
    map.closePopup();
    markers.clearLayers();
    const results = $("results");
    results.replaceChildren();
    found.forEach((facility) => {
      markers.addLayer(markerLookup.get(facility.id));
      const item = element("li");
      const button = element("button", "result");
      button.type = "button";
      button.dataset.id = facility.id;
      const glyph = element("span", "result-glyph", sportIcons[facility.kategori] || "•");
      glyph.setAttribute("aria-hidden", "true");
      glyph.style.setProperty("--swatch", data.colors[facility.kategori]);
      const text = element("span");
      text.append(element("span", "result-name", facility.nama), element("span", "result-meta", `${facility.kategori} · ${facility.kecamatan}`));
      button.append(glyph, text);
      button.addEventListener("click", () => showFacility(facility));
      item.append(button);
      results.append(item);
    });
    if (!found.length) results.append(element("li", "empty", usePrice && !validRange
      ? "Harga maksimum harus lebih besar atau sama dengan harga minimum." : "Tidak ada fasilitas yang cocok."));
    shownCount = found.length;
    $("result-count").textContent = `${shownCount} fasilitas`;
    $("mobile-result-count").textContent = shownCount;
    $("clear-filters").hidden = !Object.values(filters).some((field) => field.type === "checkbox" ? field.checked : field.value);
    $("map-caption").textContent = captions[mode]();
  }

  function filterMap() {
    if (mode === "counts" || mode === "density" || mode === "heat") switchMode("points");
    updateResults();
  }

  function clearFilters() {
    for (const field of Object.values(filters)) {
      if (field.type === "checkbox") field.checked = false;
      else field.value = "";
    }
  }

  function restoreState() {
    const hash = location.hash.slice(1);
    if (!hash.startsWith("mode=")) return false;
    const params = new URLSearchParams(hash);
    clearFilters();
    for (const [key, field] of Object.entries(filters)) {
      const value = params.get(key) || "";
      if (field.type === "checkbox") field.checked = value === "1";
      else if (field.type === "number") field.value = /^\d+$/.test(value) ? value : "";
      else field.value = value;
    }
    if (!priceUnit.value) priceMin.value = priceMax.value = "";
    const next = params.get("mode");
    switchMode(Object.hasOwn(modes, next) ? next : "points");
    return true;
  }

  function status(message) {
    actionStatus.textContent = message;
    actionStatus.hidden = false;
  }

  function resetView() {
    map.closePopup();
    map.invalidateSize({ pan: false });
    map.fitBounds(outline.getBounds(), { paddingTopLeft: [22, 22], paddingBottomRight: [33, 27], animate: false });
  }

  function syncLayout() {
    directory.open = !narrowScreen.matches;
    legend.open = !smallScreen.matches;
    resetView();
  }

  categories.forEach((name) => sport.add(new Option(name, name)));
  districtNames.forEach((name) => district.add(new Option(name, name)));
  for (const field of Object.values(filters)) {
    field.addEventListener(field.type === "search" || field.type === "number" ? "input" : "change", () => {
      if (field === priceUnit) priceMin.value = priceMax.value = "";
      filterMap();
    });
  }
  $("clear-filters").addEventListener("click", () => {
    clearFilters();
    filterMap();
    search.focus();
  });
  $("share").addEventListener("click", async () => {
    if (localFile) {
      status("Buka SportMap melalui server untuk membagikan tautan.");
      return;
    }
    const params = new URLSearchParams({ mode });
    for (const [key, field] of Object.entries(filters)) {
      if (field.type === "checkbox" ? field.checked : field.value) {
        params.set(key, field.type === "checkbox" ? "1" : field.value);
      }
    }
    const url = new URL(location.href);
    url.hash = params.toString();
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url.href);
      const localServer = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
      status(localServer ? "Tautan disalin. Alamat localhost hanya berlaku di komputer ini." : "Tautan tampilan disalin.");
    } catch {
      status("Salin tautan tampilan dari bilah alamat browser.");
    }
  });
  window.addEventListener("hashchange", () => {
    if (restoreState()) updateResults();
  });
  $("download").addEventListener("click", () => {
    const features = data.points.features.filter(({ properties }) => visibleIds.has(properties.id));
    const url = URL.createObjectURL(new Blob([JSON.stringify({ type: "FeatureCollection", features })], { type: "application/geo+json" }));
    const link = element("a");
    link.href = url;
    link.download = "sportmap-fasilitas.geojson";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(`GeoJSON berisi ${features.length} fasilitas sesuai filter.`);
  });
  $("locate").addEventListener("click", () => {
    if (!navigator.geolocation || !window.isSecureContext) {
      status("Lokasi perangkat tersedia melalui HTTPS atau localhost.");
      return;
    }
    $("locate").disabled = true;
    status("Mencari lokasi perangkat…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      $("locate").disabled = false;
      const position = L.latLng(coords.latitude, coords.longitude);
      const candidates = facilities.filter(({ id }) => visibleIds.has(id));
      if (!candidates.length) {
        status("Tidak ada fasilitas yang cocok. Ubah filter untuk mencari yang terdekat.");
        return;
      }
      const [nearest, distance] = candidates.reduce(([best, minimum], facility) => {
        const meters = position.distanceTo(markerLookup.get(facility.id).getLatLng());
        return meters < minimum ? [facility, meters] : [best, minimum];
      }, [null, Infinity]);
      locationLayer?.remove();
      locationLayer = L.circleMarker(position, { radius: 8, color: "#195641", fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map);
      showFacility(nearest);
      map.fitBounds(L.latLngBounds([position, markerLookup.get(nearest.id).getLatLng()]), { padding: [48, 48], maxZoom: 16 });
      const formatted = distance < 1000 ? `${format.format(Math.round(distance))} m` : `${decimal.format(distance / 1000)} km`;
      status(`Terdekat sesuai filter: ${nearest.nama}, ${formatted} jarak lurus.`);
    }, ({ code }) => {
      $("locate").disabled = false;
      status(code === 1 ? "Akses lokasi perangkat ditolak." : "Lokasi perangkat belum tersedia. Coba lagi.");
    }, { timeout: 10000, maximumAge: 60000 });
  });
  buttons.forEach((button) => button.addEventListener("click", () => switchMode(button.dataset.mode)));
  $("zoom-in").addEventListener("click", () => map.zoomIn());
  $("zoom-out").addEventListener("click", () => map.zoomOut());
  $("reset-map").addEventListener("click", resetView);
  basemap.addEventListener("change", setBasemap);
  map.on("zoomend", syncTileStyle);
  L.control.scale({ metric: true, imperial: false, position: "bottomright" }).addTo(map);
  narrowScreen.addEventListener("change", syncLayout);
  smallScreen.addEventListener("change", () => {
    legend.open = !smallScreen.matches;
  });
  for (const link of document.querySelectorAll(".site-nav a")) {
    link.addEventListener("click", () => {
      document.querySelector(".site-nav [aria-current]")?.removeAttribute("aria-current");
      link.setAttribute("aria-current", "location");
    });
  }
  if (localFile) {
    basemap.value = "outline";
    basemap.querySelector('[value="osm"]').disabled = true;
    basemap.title = "Peta jalan tersedia saat website dibuka melalui server.";
  }

  map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
  if (!restoreState()) switchMode("points");
  updateResults();
  syncLayout();
  setBasemap();
  renderSummary(data, facilities, categories);
  $("coverage-method").textContent = `Titik dibuffer ${format.format(radius)} m, area yang bertumpuk digabung (dissolve), lalu dipotong (clip) pada batas studi. Hasilnya menunjukkan jarak lurus.`;
  $("heat-method").textContent = `Warna hangat menunjukkan konsentrasi titik survei yang lebih tinggi dengan kernel quartic beradius ${format.format(data.heat.radius_m)} m.`;
}

loadData().then(start).catch((error) => {
  $("map-status").textContent = "Peta gagal dimuat. Pastikan semua file website sudah diekstrak.";
  $("map-status").hidden = false;
  $("result-count").textContent = "Data fasilitas gagal dimuat.";
  console.error(error);
});
