import benchy from "./assets/models/benchy-spin.webp";
import vase from "./assets/models/vase-spin.webp";
import knot from "./assets/models/knot-spin.webp";

// Each sheet is a sequence of orthographic renders. The vase repeats every 15°.
const models = {
  benchy: { src: benchy, columns: 6, rows: 6, repeats: 1 },
  vase: { src: vase, columns: 3, rows: 2, repeats: 24 },
  knot: { src: knot, columns: 6, rows: 6, repeats: 1 }
};

export function setupPreview(figure) {
  const surface = figure.querySelector(".print");
  const poster = figure.querySelector(".print > img");
  const spin = figure.querySelector(".spin");
  const range = figure.querySelector("input");
  const turn = figure.querySelector(".turn");
  const prompt = turn.querySelector("span");
  const choices = figure.querySelector(".models");
  let model = models.benchy;
  let sheet;
  let drag;

  const update = () => {
    const { columns, rows, repeats } = model;
    const frameCount = columns * rows;
    const angle = range.valueAsNumber;
    const frame = Math.round(angle * frameCount * repeats / 360) % frameCount;
    range.setAttribute("aria-valuetext", angle + " degrees");
    const ready = frame !== 0 && sheet?.naturalWidth > 0;
    poster.hidden = ready;
    spin.hidden = !ready;
    if (ready) {
      const x = frame % columns;
      const y = Math.floor(frame / columns);
      sheet.style.transform = "translate(" + (-100 * x / columns) + "%, " + (-100 * y / rows) + "%)";
    }
  };

  function loadSheet() {
    if (sheet) return;
    sheet = new Image();
    sheet.alt = "";
    sheet.style.width = model.columns * 100 + "%";
    sheet.onload = () => {
      prompt.textContent = "Drag to rotate";
      update();
    };
    sheet.onerror = () => {
      sheet = undefined;
      range.value = 0;
      update();
      prompt.textContent = "Retry rotation";
    };
    spin.replaceChildren(sheet);
    sheet.src = model.src;
  }

  function rotate(degrees) {
    loadSheet();
    range.value = ((degrees % 360) + 360) % 360;
    update();
  }

  choices.hidden = turn.hidden = range.hidden = false;
  for (const button of choices.children) {
    button.addEventListener("click", () => {
      const img = button.querySelector("img");
      prompt.textContent = "Drag to rotate";
      for (const other of choices.children) other.setAttribute("aria-pressed", String(button === other));
      poster.src = img.src;
      poster.alt = img.alt;
      figure.querySelector("strong").textContent = button.dataset.name;
      figure.querySelector(".model-caption span").textContent = button.dataset.size + " mm";
      figure.querySelector(".height").textContent = button.dataset.size.split(" × ").at(-1) + " mm";
      model = models[button.dataset.model];
      if (sheet) sheet.onload = sheet.onerror = null;
      sheet = undefined;
      spin.replaceChildren();
      range.step = 360 / (model.rows * model.columns * model.repeats);
      range.max = 360 - Number(range.step);
      range.value = 0;
      update();
    });
  }

  // A native range provides keyboard and assistive controls. Pointer motion
  // is relative to the starting angle, so grabbing never makes the model jump.
  range.addEventListener("input", () => rotate(range.valueAsNumber));
  surface.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    drag = { start: event.clientX, angle: range.valueAsNumber, distance: 0 };
    loadSheet();
  });
  surface.addEventListener("pointermove", (event) => {
    if (!drag || !surface.hasPointerCapture(event.pointerId)) return;
    drag.distance = event.clientX - drag.start;
    rotate(drag.angle + drag.distance / surface.clientWidth * 360);
  });
  surface.addEventListener("pointerup", (event) => {
    if (!event.isPrimary) return;
    if (drag && Math.abs(drag.distance) < 3) rotate(drag.angle + 40);
    drag = null;
  });
  surface.addEventListener("lostpointercapture", () => { drag = null; });
  turn.addEventListener("click", () => rotate(range.valueAsNumber + 40));
}

export function setupGallery(gallery, dialog, capture) {
  const views = gallery.querySelector(".views");
  const expand = gallery.querySelector(".expand");
  const figures = [...gallery.querySelectorAll("figure")];
  const display = (target) => {
    for (const figure of figures) figure.hidden = target !== figure.id;
    for (const button of views.children) {
      button.setAttribute("aria-pressed", String(button.getAttribute("aria-controls") === target));
    }
  };
  for (const button of views.children) {
    button.addEventListener("click", () => display(button.getAttribute("aria-controls")));
  }
  function followHash() {
    const id = location.hash.slice(1);
    if (!figures.some(figure => figure.id === id)) return;
    display(id);
    gallery.scrollIntoView();
  }
  views.hidden = false;
  display(figures[0].id);
  followHash();
  window.addEventListener("hashchange", followHash);

  if (!dialog.showModal) return;
  expand.hidden = false;
  const enlarge = () => {
    const figure = figures.find(figure => !figure.hidden);
    const original = figure.querySelector("img");
    const image = dialog.querySelector("img");
    image.src = original.currentSrc || original.src;
    image.alt = original.alt;
    capture("volum_screenshot_opened", { screenshot: figure.dataset.shot });
    dialog.showModal();
  };
  expand.addEventListener("click", enlarge);
  for (const figure of figures) figure.querySelector("img").addEventListener("click", enlarge);
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
