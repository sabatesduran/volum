import {
  createIcons, ArchiveRestore, ArrowDown, ArrowUpRight, Box, ChevronRight, CloudOff,
  Download, FileBox, FolderCheck, Heart, Layers, LayoutGrid, Maximize2, Menu,
  Rotate3d, Server, Smartphone, Star, X
} from "lucide";
import { capture, initAnalytics } from "./analytics.js";
import { setupPreview, setupGallery } from "./preview.js";

createIcons({
  icons: {
    ArchiveRestore, ArrowDown, ArrowUpRight, Box, ChevronRight, CloudOff,
    Download, FileBox, FolderCheck, Heart, Layers, LayoutGrid, Maximize2, Menu,
    Rotate3d, Server, Smartphone, Star, X
  },
  attrs: { "aria-hidden": "true" }
});
void initAnalytics();
setupPreview(document.querySelector(".model"));
setupGallery(document.querySelector(".showcase"), document.querySelector("dialog"), capture);

async function updateStars() {
  const label = document.querySelector("[data-stars]");
  try {
    const response = await fetch("/api/stars", { signal: AbortSignal.timeout(4500) });
    if (!response.ok) return;
    const { stars } = await response.json();
    if (Number.isSafeInteger(stars) && stars >= 0) label.textContent = stars.toLocaleString("en-US");
  } catch {
    // Static hosts and offline visitors keep the build-time count and repo link.
  }
}
void updateStars();

const version = document.body.dataset.version;
let detectedPlatform = "unknown";

const detectPlatform = async () => {
  const ua = navigator.userAgent || "";
  const platform = navigator.userAgentData?.platform || navigator.platform || "";
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(platform) && navigator.maxTouchPoints > 1)) return "ios";
  if (/mac/i.test(platform) || /macintosh/i.test(ua)) return "macos";
  if (/win/i.test(platform) || /windows/i.test(ua)) {
    try {
      const values = await navigator.userAgentData?.getHighEntropyValues?.(["architecture"]);
      if (values?.architecture === "arm") return "windowsArm";
    } catch {
      // A direct x64 download remains the safest fallback when architecture hints are unavailable.
    }
    return "windows";
  }
  if (/linux/i.test(platform) || /linux/i.test(ua)) return "linux";
  return "unknown";
};

async function applyPlatformDownload() {
  detectedPlatform = await detectPlatform();
  const platform = detectedPlatform === "windowsArm" ? "windows" : detectedPlatform;
  const architecture = detectedPlatform === "windowsArm" ? "arm64" : "x86_64";
  const card = document.querySelector('[data-platform-card="' + platform + '"]');
  if (!card) return;
  const download = platform === "windows"
    ? card.querySelector('[data-download-architecture="' + architecture + '"]')
    : card.querySelector("[data-download]");
  download.classList.add("is-detected");
  // The phone app requires pairing, so show the setup details before installation.
  if (platform === "ios" || platform === "android") {
    document.body.classList.add("on-mobile");
    return;
  }
  const labels = {
    macos: "Download for macOS",
    windows: "Download for Windows",
    windowsArm: "Download Windows ARM64",
    linux: "Download AppImage"
  };
  const button = document.querySelector("[data-platform-download]");
  button.href = download.href;
  button.dataset.downloadPlatform = platform;
  button.dataset.downloadArchitecture = download.dataset.downloadArchitecture;
  button.querySelector("span").textContent = labels[detectedPlatform];
}
void applyPlatformDownload();

const nav = document.getElementById("navigation");
const navToggle = document.querySelector(".menu-toggle");
navToggle.hidden = false;
const isNavOpen = () => navToggle.getAttribute("aria-expanded") === "true";
const setNavOpen = (open) => {
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
};

navToggle.addEventListener("click", () => setNavOpen(!isNavOpen()));

nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
  capture("volum_nav_clicked", { destination: link.getAttribute("href") || "unknown" });
  setNavOpen(false);
}));

document.addEventListener("click", (event) => {
  if (!isNavOpen()) return;
  if (nav.contains(event.target) || navToggle.contains(event.target)) return;
  setNavOpen(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !isNavOpen()) return;
  setNavOpen(false);
  navToggle.focus();
});

document.querySelectorAll("[data-download]").forEach((link) => link.addEventListener("click", () => {
  capture("volum_download_clicked", {
    architecture: link.dataset.downloadArchitecture || "unknown",
    detected_platform: detectedPlatform,
    location: link.dataset.downloadLocation || "unknown",
    platform: link.dataset.downloadPlatform || "unknown",
    version
  });
}));

document.querySelectorAll("[data-github-location]").forEach((link) => link.addEventListener("click", () => {
  capture("volum_github_opened", { location: link.dataset.githubLocation || "unknown" });
}));

document.querySelectorAll("[data-support-location]").forEach((link) => link.addEventListener("click", () => {
  capture("volum_support_clicked", { location: link.dataset.supportLocation || "unknown" });
}));

document.querySelectorAll(".questions details").forEach((details) => details.addEventListener("toggle", () => {
  if (!details.open) return;
  capture("volum_faq_opened", { question: details.dataset.faqId || "unknown" });
  document.querySelectorAll(".questions details").forEach((other) => {
    if (other !== details) other.removeAttribute("open");
  });
}));

const year = document.querySelector("[data-year]");
if (year) year.textContent = String(new Date().getFullYear());
