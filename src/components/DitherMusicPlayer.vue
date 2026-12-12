<template>
  <div class="dmp">
    <!-- full widget -->
    <transition name="dmp-pop" @after-enter="layout">
      <section
        v-if="showCard"
        ref="card"
        class="dmp-card"
        aria-label="Music player"
        @pointerenter="bgHover = true"
        @pointerleave="bgHover = false"
      >
      <canvas ref="dither" class="dmp-card__dither" aria-hidden="true"></canvas>

      <button type="button" class="dmp-card__close" aria-label="Tutup player" @click.stop="close">
        <i class="uil uil-multiply"></i>
      </button>

      <div class="dmp-card__body">
        <div class="dmp-card__head">
          <div ref="thumb" class="dmp-card__thumb">
            <img v-if="track.cover" :src="track.cover" :alt="track.title" draggable="false" />
            <i v-else class="uil uil-music dmp-card__thumb-fallback"></i>
          </div>
          <div class="dmp-card__meta">
            <h3 ref="title" class="dmp-card__title" :class="{ 'is-overflow': titleMarquee }">
              <span
                ref="titleInner"
                class="dmp-card__title-inner"
                :class="{ 'is-scrolling': titleMarquee }"
                :style="titleMarquee ? { '--dmp-shift': titleShift + 'px' } : null"
              >{{ track.title }}</span>
            </h3>
            <p class="dmp-card__artist">{{ track.artist }}</p>
          </div>
        </div>

        <div
          ref="seek"
          class="dmp-card__seek"
          role="slider"
          tabindex="0"
          aria-label="Seek audio"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(scrubbing ? scrubTime : displaySeconds)"
          @pointerdown="seekStart"
          @pointermove="seekMove"
          @pointerup="seekEnd"
          @pointercancel="seekEnd"
          @pointerleave="seekLeave"
          @keydown="seekKey"
        >
          <canvas ref="dots" class="dmp-card__dots" aria-hidden="true"></canvas>
          <div v-if="hoverTime !== null" class="dmp-card__tip" :style="{ left: tipLeft + 'px' }">
            {{ fmt(hoverTime) }}
          </div>
        </div>

        <div class="dmp-card__bottom">
          <span class="dmp-card__time">{{ fmt(scrubbing ? scrubTime : displaySeconds) }}</span>

          <div class="dmp-card__controls">
            <button
              type="button"
              class="dmp-skip"
              aria-label="Sebelumnya"
              :disabled="!canSkip"
              @click="prev"
            >
              <canvas ref="prevIcon" class="dmp-skip__icon" aria-hidden="true"></canvas>
            </button>

            <button
              type="button"
              class="dmp-play"
              :aria-label="isPlaying ? 'Pause' : 'Play'"
              @click="toggle"
            >
              <canvas ref="playIcon" class="dmp-play__icon" aria-hidden="true"></canvas>
            </button>

            <button
              type="button"
              class="dmp-skip"
              aria-label="Berikutnya"
              :disabled="!canSkip"
              @click="next"
            >
              <canvas ref="nextIcon" class="dmp-skip__icon" aria-hidden="true"></canvas>
            </button>
          </div>

          <span class="dmp-card__time dmp-card__time--right">{{ fmt(duration) }}</span>
        </div>
      </div>
      </section>
    </transition>
  </div>
</template>

<script>
import { MUSIC_TRACKS, musicState, toggleMusic, playNext, playPrev } from "./musicPlayer";

const EQ_PITCH = 4;
const BAR_HEIGHT = 64;
const MAX_ROWS = 12;
const BAND_COUNT = 24;
const MAX_COLS = 160;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const clamp01 = (v) => clamp(v, 0, 1);

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function bayer2(x, y) {
  return ((Math.floor(x) % 2) * 2 + (Math.floor(y) % 2) * 3) % 4;
}

function bayer8(x, y) {
  const b0 = bayer2(x, y);
  const b1 = bayer2(x * 0.5, y * 0.5);
  const b2 = bayer2(x * 0.25, y * 0.25);
  return (b2 * 16 + b1 * 4 + b0 + 0.5) / 64;
}

const BAYER = new Float32Array(64);
for (let y = 0; y < 8; y += 1) {
  for (let x = 0; x < 8; x += 1) BAYER[y * 8 + x] = bayer8(x, y);
}

function hash12(x, y) {
  const fx = x * 0.1031;
  const fy = y * 0.1031;
  let px = fx - Math.floor(fx);
  let py = fy - Math.floor(fy);
  let pz = px;
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d;
  py += d;
  pz += d;
  const r = (px + py) * pz;
  return r - Math.floor(r);
}

function coverUv(u, v, cardAspect, texAspect) {
  let su = u;
  let sv = v;
  if (cardAspect > texAspect) sv = v * (texAspect / cardAspect);
  else su = (u - 0.5) * (cardAspect / Math.max(texAspect, 0.01)) + 0.5;
  return [clamp01(su), clamp01(sv)];
}

function samplePixel(sample, u, v) {
  const x = clamp(Math.floor(u * sample.w), 0, sample.w - 1);
  const y = clamp(Math.floor(v * sample.h), 0, sample.h - 1);
  const i = (y * sample.w + x) * 4;
  return [sample.data[i], sample.data[i + 1], sample.data[i + 2]];
}

function luminance(r, g, b) {
  // campuran luma + max channel: warna jenuh (merah/biru gelap) tetap kebaca terang
  const l = (0.6 * (0.2126 * r + 0.7152 * g + 0.0722 * b) + 0.4 * Math.max(r, g, b)) / 255;
  return clamp01((Math.pow(Math.max(l, 0), 0.9) - 0.5) * 1.25 + 0.5);
}

const _rgb = new Float32Array(3);
// sample tanpa alokasi array (sebelumnya bikin GC spike -> freeze di device kentang)
function fetchRGB(art, u, v, cardAspect, texAspect) {
  let su = u;
  let sv = v;
  if (cardAspect > texAspect) sv = v * (texAspect / cardAspect);
  else su = (u - 0.5) * (cardAspect / Math.max(texAspect, 0.01)) + 0.5;
  const x = Math.min(art.w - 1, Math.max(0, Math.floor(su * art.w)));
  const y = Math.min(art.h - 1, Math.max(0, Math.floor(sv * art.h)));
  const i = (y * art.w + x) * 4;
  _rgb[0] = art.data[i];
  _rgb[1] = art.data[i + 1];
  _rgb[2] = art.data[i + 2];
}

// adaptive quality: level naik otomatis kalau device ngelag (persist antar buka-tutup)
const LOW_END =
  typeof navigator !== "undefined" &&
  ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4);
const QUALITY = { level: LOW_END ? 1 : 0 };
const Q_CELL = [1, 1.5, 2, 2];
const Q_BG_MS = [33, 45, 66, 250];
const Q_PROG_MS = [30, 33, 40, 50];

function syntheticSpectrum(t, out) {
  for (let i = 0; i < BAND_COUNT; i += 1) {
    const freq = 2.1 + i * 0.73;
    const phase = i * 1.37;
    const wave =
      0.5 +
      0.28 * Math.sin(t * freq + phase) +
      0.16 * Math.sin(t * (freq * 1.61) - phase * 0.5) +
      0.08 * Math.cos(t * 7.4 + i * 2.1);
    out[i] = Math.max(0.04, Math.min(1, wave * (1 - i * 0.05)));
  }
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;
  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function buildPlayDots() {
  const dots = [];
  for (let row = 0; row < 20; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      if (pointInTriangle(gx, gy, 3.8, 1.2, 3.8, 18.8, 17.8, 10)) {
        dots.push({ x: gx * 2, y: gy * 2 });
      }
    }
  }
  return dots;
}

function buildPauseDots() {
  const dots = [];
  for (let row = 2; row <= 17; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      if ((col >= 4 && col <= 7) || (col >= 12 && col <= 15)) {
        dots.push({ x: (col + 0.5) * 2, y: (row + 0.5) * 2 });
      }
    }
  }
  return dots;
}

function buildSkipDots(direction) {
  const dots = [];
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      const inBar =
        direction === "prev"
          ? col >= 2 && col <= 3 && row >= 2 && row <= 13
          : col >= 12 && col <= 13 && row >= 2 && row <= 13;
      const inTri =
        direction === "prev"
          ? pointInTriangle(gx, gy, 5.2, 8, 14, 2.2, 14, 13.8)
          : pointInTriangle(gx, gy, 10.8, 8, 2, 2.2, 2, 13.8);
      if (inBar || inTri) dots.push({ x: gx * 2, y: gy * 2 });
    }
  }
  return dots;
}

const PLAY_DOTS = buildPlayDots();
const PAUSE_DOTS = buildPauseDots();
const PREV_DOTS = buildSkipDots("prev");
const NEXT_DOTS = buildSkipDots("next");

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const whole = Math.floor(sec);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export default {
  name: "DitherMusicPlayer",
  data() {
    return {
      isMobile: false,
      moving: false,
      bgHover: false,
      scrubbing: false,
      scrubTime: 0,
      displaySeconds: 0,
      hoverTime: null,
      hoverX: 0,
      titleMarquee: false,
      titleShift: 0,
    };
  },
  computed: {
    track() {
      return musicState.currentTrack;
    },
    isPlaying() {
      return musicState.isPlaying;
    },
    showCard() {
      return !!(musicState.playerOpen && this.track);
    },
    duration() {
      const live = musicState.duration || 0;
      return live > 0 ? live : this.trackDurationSec;
    },
    trackDurationSec() {
      const t = this.track;
      if (!t || !t.duration) return 0;
      const parts = String(t.duration).split(":").map(Number);
      return parts.length === 2 ? parts[0] * 60 + parts[1] : 0;
    },
    canSkip() {
      return MUSIC_TRACKS.length > 1;
    },
    tipLeft() {
      const w = this._progW || 300;
      return Math.max(24, Math.min(w - 24, this.hoverX));
    },
  },
  watch: {
    showCard(open) {
      if (open) this.$nextTick(() => this.start());
      else this.stop();
    },
    "track.src"() {
      this.resetTrackView();
    },
    isPlaying(playing) {
      if (!this._iconTo) return;
      this._iconFrom = this._iconTo;
      this._iconTo = playing ? PAUSE_DOTS : PLAY_DOTS;
      this._iconMorph = 0;
      this.drawPlayIcon();
    },
  },
  mounted() {
    this._imgCache = new Map();
    this._reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    this._mq = window.matchMedia("(max-width: 767px)");
    this.syncMobile = () => {
      this.isMobile = this._mq.matches;
    };
    this.syncMobile();
    if (this._mq.addEventListener) this._mq.addEventListener("change", this.syncMobile);
    else this._mq.addListener(this.syncMobile);

    this.onMove = () => {
      this.moving = true;
      clearTimeout(this._idle);
      this._idle = setTimeout(() => {
        this.moving = false;
      }, 1200);
    };
    this._evs = ["touchstart", "touchmove", "scroll", "wheel"];
    this._evs.forEach((e) => window.addEventListener(e, this.onMove, { passive: true }));

    this.onResize = () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        if (this.showCard) this.layout();
      }, 120);
    };
    window.addEventListener("resize", this.onResize);
    if (this.showCard) this.$nextTick(this.start);

    // klik di luar widget / Escape = tutup
    this.onOutside = (e) => {
      if (!musicState.playerOpen) return;
      const el = e.target instanceof Element ? e.target : null;
      if (el && el.closest(".dmp, .now-playing, .chatbot-music-toggle")) return;
      musicState.playerOpen = false;
    };
    this.onKeydown = (e) => {
      if (e.key === "Escape" && musicState.playerOpen) musicState.playerOpen = false;
    };
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("keydown", this.onKeydown);
  },
  beforeUnmount() {
    this.stop();
    clearTimeout(this._idle);
    clearTimeout(this._resizeTimer);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("keydown", this.onKeydown);
    if (this._mq) {
      if (this._mq.removeEventListener) this._mq.removeEventListener("change", this.syncMobile);
      else this._mq.removeListener(this.syncMobile);
    }
    if (this._evs) this._evs.forEach((e) => window.removeEventListener(e, this.onMove));
  },
  methods: {
    openPlayer() {
      musicState.playerOpen = true;
    },
    close() {
      musicState.playerOpen = false;
    },
    fmt(sec) {
      return fmtTime(sec);
    },
    toggle() {
      toggleMusic();
    },
    next() {
      playNext();
    },
    prev() {
      playPrev();
    },

    start() {
      if (!this.showCard) return;
      this.layout();
      this.loadArtwork();
      this.measureTitle();
      this._iconTo = this.isPlaying ? PAUSE_DOTS : PLAY_DOTS;
      this._iconFrom = this._iconTo;
      this._iconMorph = 1;
      this.drawAllIcons();
      this.startLoop();
    },

    stop() {
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = null;
      }
    },

    startLoop() {
      this.stop();
      this._lastFrame = performance.now();
      this._lastDraw = 0;
      this._lastProg = 0;
      this._slowMs = 0;

      const loop = (now) => {
        if (!this.showCard) {
          this._raf = null;
          return;
        }
        const rawDt = Math.max(0, (now - this._lastFrame) / 1000);
        const frameDt = Math.min(0.05, rawDt);
        this._lastFrame = now;
        this._t = (this._t || 0) + frameDt;

        const q = QUALITY.level;
        const t0 = performance.now();

        if (now - this._lastDraw >= Q_BG_MS[q]) {
          const drawDt = Math.min(0.1, (now - this._lastDraw) / 1000 || 0.016);
          this._lastDraw = now;
          this.drawDither(drawDt);
        }

        const active = this.isPlaying || this.scrubbing || this._hoverActive;
        const progMs = active ? Q_PROG_MS[q] : 100;
        if (now - this._lastProg >= progMs) {
          const progDt = Math.min(0.1, (now - this._lastProg) / 1000 || 0.016);
          this._lastProg = now;
          this.drawProgress(progDt);
        }

        if (this._iconMorph < 1) {
          this._iconMorph = Math.min(1, this._iconMorph + frameDt / 0.22);
          this.drawPlayIcon();
        }

        // governor: kalau frame berat / drop terus 1.5 detik -> turunin kualitas
        const cost = performance.now() - t0;
        if (this.isPlaying || this._dissolveActive) {
          if (rawDt > 0.045 || cost > 9) {
            this._slowMs += rawDt * 1000;
            if (this._slowMs >= 1500) {
              this._slowMs = 0;
              this.degradeQuality();
            }
          } else {
            this._slowMs = Math.max(0, this._slowMs - rawDt * 500);
          }
        }

        this._raf = requestAnimationFrame(loop);
      };

      this._raf = requestAnimationFrame(loop);
    },

    degradeQuality() {
      if (QUALITY.level >= 3) return;
      QUALITY.level += 1;
      this._lastBiasQ = null;
      this.layout();
      this.drawDither(0.016, true);
    },

    layout() {
      const card = this.$refs.card;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));

      const cell = (w < 360 ? 3.5 : 3) * Q_CELL[QUALITY.level];
      const cols = Math.max(1, Math.ceil(w / cell));
      const rows = Math.max(1, Math.ceil(h / cell));
      const dither = this.$refs.dither;
      if (dither) {
        if (this._cols !== cols || this._rows !== rows) {
          dither.width = cols;
          dither.height = rows;
          this._imgData = dither.getContext("2d").createImageData(cols, rows);
        }
        this._ditherCtx = dither.getContext("2d");
        this._cols = cols;
        this._rows = rows;
        this._baseLum = new Float32Array(cols * rows);
        this._baseMul = new Float32Array(cols * rows);
        this._baseValid = false;
        this._cssW = w;
        this._cssH = h;
      }

      const seek = this.$refs.seek;
      const dots = this.$refs.dots;
      if (seek && dots) {
        const sw = Math.max(1, seek.clientWidth);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const pw = Math.round(sw * dpr);
        const ph = Math.round(BAR_HEIGHT * dpr);
        if (dots.width !== pw || dots.height !== ph) {
          dots.width = pw;
          dots.height = ph;
        }
        this._progCtx = dots.getContext("2d");
        this._progW = sw;
        this._progDpr = dpr;
        this._colsP = Math.max(8, Math.min(MAX_COLS, Math.floor(sw / EQ_PITCH)));

        if (!this._heights || this._heights.length < this._colsP) {
          this._heights = new Float32Array(MAX_COLS);
          this._vels = new Float32Array(MAX_COLS);
          this._peaks = new Float32Array(MAX_COLS);
          this._holds = new Float32Array(MAX_COLS);
          this._peakVels = new Float32Array(MAX_COLS);
          this._bands = new Float32Array(BAND_COUNT);
          this._bx = Array.from({ length: 6 }, () => []);
          this._by = Array.from({ length: 6 }, () => []);
          this._br = Array.from({ length: 6 }, () => []);
        }
      }

      this.measureThumbCell();
    },

    measureThumbCell() {
      const card = this.$refs.card;
      const thumb = this.$refs.thumb;
      if (!card || !thumb || !this._cols) return;
      const c = card.getBoundingClientRect();
      const t = thumb.getBoundingClientRect();
      if (!c.width || !c.height) return;
      this._thumbCell = {
        x: ((t.left - c.left + t.width / 2) / c.width) * this._cols,
        y: ((t.top - c.top + t.height / 2) / c.height) * this._rows,
      };
    },

    measureTitle() {
      this.$nextTick(() => {
        const outer = this.$refs.title;
        const inner = this.$refs.titleInner;
        if (!outer || !inner) return;
        const diff = inner.scrollWidth - outer.clientWidth;
        const overflow = diff > 4;
        this.titleMarquee = overflow && !this._reduced;
        this.titleShift = overflow ? -diff : 0;
        this.measureThumbCell();
      });
    },

    resetTrackView() {
      this._displayPos = 0;
      this._lastUiSec = -1;
      this.displaySeconds = 0;
      this._dissolve = 0;
      if (this._heights) {
        this._heights.fill(0);
        this._vels.fill(0);
        this._peaks.fill(0);
        this._holds.fill(0);
        this._peakVels.fill(0);
      }
      this.measureTitle();
      this.loadArtwork();
    },

    loadImage(src) {
      if (this._imgCache.has(src)) return Promise.resolve(this._imgCache.get(src));
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          this._imgCache.set(src, img);
          resolve(img);
        };
        img.onerror = reject;
        img.src = src;
      });
    },

    makeSample(img) {
      const w = img.naturalWidth || 1;
      const h = img.naturalHeight || 1;
      const scale = Math.min(1, 128 / Math.max(w, h));
      const sw = Math.max(1, Math.round(w * scale));
      const sh = Math.max(1, Math.round(h * scale));
      const c = document.createElement("canvas");
      c.width = sw;
      c.height = sh;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, sw, sh);
      try {
        const data = ctx.getImageData(0, 0, sw, sh).data;
        // auto-level: cari p98 kecerahan, kalau artwork gelap -> gain supaya dot-nya keliatan
        const hist = new Uint32Array(256);
        const n = sw * sh;
        for (let i = 0; i < n; i += 1) {
          const k = i * 4;
          const r = data[k];
          const g = data[k + 1];
          const b = data[k + 2];
          const l = 0.6 * (0.2126 * r + 0.7152 * g + 0.0722 * b) + 0.4 * Math.max(r, g, b);
          hist[Math.min(255, Math.round(l))] += 1;
        }
        let acc = 0;
        let p98 = 255;
        for (let v = 255; v >= 0; v -= 1) {
          acc += hist[v];
          if (acc >= n * 0.02) {
            p98 = v;
            break;
          }
        }
        const gain = p98 < 1 ? 1 : clamp(215 / p98, 1, 4.5);
        if (gain > 1.05) {
          for (let i = 0; i < n; i += 1) {
            const k = i * 4;
            data[k] = Math.min(255, data[k] * gain);
            data[k + 1] = Math.min(255, data[k + 1] * gain);
            data[k + 2] = Math.min(255, data[k + 2] * gain);
          }
        }
        const boost = gain > 1.6 ? 1.3 : gain > 1.2 ? 1.15 : 1;
        return { data, w: sw, h: sh, aspect: w / h, boost };
      } catch {
        return null;
      }
    },

    loadArtwork() {
      const src = this.track && this.track.cover;
      if (!src || !this._imgCache) return;
      this.loadImage(src)
        .then((img) => {
          if (!this.showCard || !this.track || this.track.cover !== src) return;
          const next = this.makeSample(img);
          if (!next) return;
          if (this._sample) {
            this._prevSample = this._sample;
            this._prevAspect = this._aspect;
          }
          this._sample = next;
          this._aspect = next.aspect;
          this._dissolve = 0;
          this._dissolveActive = true;
          this._baseValid = false;
          this.drawDither(0.016);
        })
        .catch(() => {});
    },

    drawDither(dt, force) {
      const ctx = this._ditherCtx;
      const cols = this._cols;
      const rows = this._rows;
      if (!ctx || !cols || !rows || !this._imgData || !this._baseLum) return;

      if (this._dissolveActive) {
        const dur = this._reduced ? 0.18 : 0.8;
        this._dissolve = Math.min(1, (this._dissolve || 0) + dt / dur);
        if (this._dissolve >= 1) this._dissolveActive = false;
      }

      const frozen = QUALITY.level >= 3;
      const waveOn = this.isPlaying && !this._reduced;
      const hoverBias = this.bgHover && !this._reduced && !frozen ? 0.03 : 0;
      const wave = waveOn ? 0.018 + 0.022 * Math.sin((this._t || 0) * 1.7) : 0;
      const bias = hoverBias + wave;
      const data = this._imgData.data;
      const lumA = this._baseLum;
      const mulA = this._baseMul;

      const steady = !this._dissolveActive && this._baseValid && !force;
      if (steady) {
        // bias kuantisasi: kalau ga berubah, skip total (0 CPU saat pause / freeze)
        // saat playing ada wave spasial -> wajib redraw tiap tick
        if (!waveOn) {
          const qb = Math.round(bias * 250);
          if (qb === this._lastBiasQ) return;
          this._lastBiasQ = qb;
        }
      } else {
        const art = this._sample;
        const prev = this._prevSample;
        const dissolve = this._dissolveActive ? this._dissolve || 0 : 1;
        const aspect = (art && art.aspect) || 1;
        const prevAspect = (prev && this._prevAspect) || aspect;
        const maxAlpha = art || prev ? 0.42 * ((art && art.boost) || 1) : 0.08;
        const cardAspect = cols / rows;
        const thumb = this._thumbCell || { x: cols * 0.2, y: rows * 0.2 };
        const diag = Math.hypot(cols, rows) || 1;
        const blending = this._dissolveActive || dissolve < 1;

        for (let y = 0; y < rows; y += 1) {
          const v = (y + 0.5) / rows;
          let vMask = 1;
          if (v > 0.55) vMask = 0.25 * (1 - smoothstep(0.55, 0.7, v));
          else if (v > 0.3) vMask = 0.85 + (0.25 - 0.85) * smoothstep(0.3, 0.55, v);
          else vMask = 1 + (0.85 - 1) * smoothstep(0, 0.3, v);

          for (let x = 0; x < cols; x += 1) {
            const idx = y * cols + x;
            const i = idx * 4;
            if (vMask <= 0.002) {
              data[i + 3] = 0;
              mulA[idx] = 0;
              continue;
            }

            const u = (x + 0.5) / cols;
            const bayer = BAYER[(y & 7) * 8 + (x & 7)];
            let lum = 0.22 + 0.28 * hash12(x, y);
            let r = 255;
            let g = 255;
            let b = 255;

            if (art) {
              fetchRGB(art, u, v, cardAspect, aspect);
              const ar = _rgb[0];
              const ag = _rgb[1];
              const ab = _rgb[2];
              lum = luminance(ar, ag, ab);
              r = ar;
              g = ag;
              b = ab;

              if (blending) {
                let oldLum = lum;
                let oldR = ar;
                let oldG = ag;
                let oldB = ab;
                if (prev) {
                  fetchRGB(prev, u, v, cardAspect, prevAspect);
                  oldR = _rgb[0];
                  oldG = _rgb[1];
                  oldB = _rgb[2];
                  oldLum = luminance(oldR, oldG, oldB);
                }
                const radial = Math.hypot(x + 0.5 - thumb.x, y + 0.5 - thumb.y) / diag;
                const threshold = 0.7 * clamp01(radial * 1.15) + 0.3 * bayer;
                const mix = smoothstep(threshold - 0.08, threshold + 0.08, dissolve);
                lum = oldLum + (lum - oldLum) * mix;
                r = oldR + (ar - oldR) * mix;
                g = oldG + (ag - oldG) * mix;
                b = oldB + (ab - oldB) * mix;
              }

              const gray = 0.299 * r + 0.587 * g + 0.114 * b;
              r = clamp(gray + (r - gray) * 1.28, 0, 255);
              g = clamp(gray + (g - gray) * 1.28, 0, 255);
              b = clamp(gray + (b - gray) * 1.28, 0, 255);
            }

            lumA[idx] = lum;
            mulA[idx] = vMask * maxAlpha * 255;
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
          }
        }
        this._baseValid = !this._dissolveActive;
        this._lastBiasQ = Math.round(bias * 250);
      }

      // pass murah: alpha dari base + bias; pas playing, grain-nya digeser gelombang (ombak)
      const wt = this._t || 0;
      for (let y = 0, idx = 0; y < rows; y += 1) {
        const by = (y & 7) * 8;
        const sway = waveOn ? Math.sin(y * 0.15 + wt * 1.1) * 3 : 0;
        for (let x = 0; x < cols; x += 1, idx += 1) {
          if (mulA[idx] <= 0) continue;
          let lum = lumA[idx];
          let m = mulA[idx];
          let wv = 0;
          if (waveOn) {
            const ripple = Math.sin((x * 0.6 + y) * 0.07 - wt * 0.85);
            const sx = x + sway + ripple * 1.8;
            const sy = y + Math.cos(x * 0.1 - wt * 0.6) * 1.6;
            const sxi = sx <= 0 ? 0 : sx >= cols - 1 ? cols - 1 : Math.round(sx);
            const syi = sy <= 0 ? 0 : sy >= rows - 1 ? rows - 1 : Math.round(sy);
            const si = syi * cols + sxi;
            m = mulA[si] * (1 + ripple * 0.25);
            lum = lumA[si];
            if (m <= 0) {
              data[idx * 4 + 3] = 0;
              continue;
            }
            wv = ripple * 0.06;
          }
          let t = (lum + bias + wv - BAYER[by + (x & 7)] + 0.08) / 0.16;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          data[idx * 4 + 3] = (t * t * (3 - 2 * t) * m + 0.5) | 0;
        }
      }

      // saat wave aktif jangan biarkan frame wave "nyangkut" ke-skip pas pause
      if (waveOn) this._lastBiasQ = null;

      ctx.putImageData(this._imgData, 0, 0);
    },

    drawProgress(dt) {
      const ctx = this._progCtx;
      const w = this._progW;
      const cols = this._colsP;
      if (!ctx || !w || !cols) return;

      const dpr = this._progDpr || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, BAR_HEIGHT);

      const dur = this.duration || 0;
      const audio = window.__dmpAudio;
      const live = audio ? audio.currentTime || 0 : musicState.currentTime || 0;
      let target = dur > 0 ? clamp01(live / dur) : 0;
      if (this.scrubbing) target = this._scrubRatio || 0;

      const diff = target - (this._displayPos || 0);
      if (Math.abs(diff) > 0.0002) {
        this._displayPos = (this._displayPos || 0) + diff * Math.min(1, dt * 18);
      } else {
        this._displayPos = target;
      }
      if (this.scrubbing) this._displayPos = target;

      const shown = Math.floor((this._displayPos || 0) * dur);
      if (!this.scrubbing && shown !== this._lastUiSec) {
        this._lastUiSec = shown;
        this.displaySeconds = shown;
      }

      if (this.isPlaying) syntheticSpectrum(this._t || 0, this._bands);
      else this._bands.fill(0);

      const playhead = (this._displayPos || 0) * (cols - 1);
      let buffered = 0;
      if (audio && dur > 0 && audio.buffered && audio.buffered.length) {
        buffered = clamp01(audio.buffered.end(audio.buffered.length - 1) / dur);
      }
      const bufferedCols = buffered * (cols - 1);
      const hoverCol = this.hoverX !== null && this._hoverActive ? this.hoverX / EQ_PITCH - 0.5 : null;
      const maxRows = this._reduced ? 2 : MAX_ROWS;

      const heights = this._heights;
      const vels = this._vels;
      const peaks = this._peaks;
      const holds = this._holds;
      const peakVels = this._peakVels;
      const bands = this._bands;

      for (let c = 0; c < cols; c += 1) {
        let targetH = 0;
        if (this.isPlaying) {
          const dist = Math.abs(c - playhead);
          if (dist <= 16) {
            const u = dist / 12.5;
            const superGauss = Math.exp(-(u * u * u * u));
            const bA = (c * 7) % BAND_COUNT;
            const bB = (c * 13 + 5) % BAND_COUNT;
            const spec = Math.max(0.08, bands[bA] * 0.72 + bands[bB] * 0.28);
            const jitter = 0.94 + hash12(c, 7) * 0.12;
            targetH = Math.min(maxRows * 0.86, spec * superGauss * jitter * maxRows * 0.92);
          }
        }

        if (this.scrubbing && hoverCol !== null) {
          const hd = Math.abs(c - hoverCol);
          if (hd <= 6) targetH = Math.max(targetH, (1 - hd / 6.5) * maxRows * 0.75);
        }

        // pause = redraw tiap 100ms -> spring meledak (bar kedap-kedip 0/full); substep dt
        const steps = Math.max(1, Math.ceil(dt / 0.025));
        const sub = dt / steps;
        for (let s = 0; s < steps; s += 1) {
          const force = (targetH - heights[c]) * 260 - vels[c] * 20;
          vels[c] += force * sub;
          heights[c] = Math.max(0, heights[c] + vels[c] * sub);
        }

        if (heights[c] >= peaks[c]) {
          peaks[c] = heights[c];
          holds[c] = 0.2;
          peakVels[c] = 0;
        } else if (holds[c] > 0) {
          holds[c] = Math.max(0, holds[c] - dt);
        } else {
          peakVels[c] += 28 * dt;
          peaks[c] = Math.max(heights[c], peaks[c] - peakVels[c] * dt);
        }
      }

      for (let b = 0; b < 6; b += 1) {
        this._bx[b].length = 0;
        this._by[b].length = 0;
        this._br[b].length = 0;
      }

      const baseY = BAR_HEIGHT - 4;
      const rowStep = 4;
      const offsetX = (w - cols * EQ_PITCH) * 0.5 + EQ_PITCH * 0.5;
      const push = (x, y, r, alpha) => {
        if (r <= 0.1 || alpha <= 0.05) return;
        const clamped = clamp01(alpha);
        const bucket = clamp(Math.round(((clamped - 0.2) / 0.75) * 5), 0, 5);
        this._bx[bucket].push(x);
        this._by[bucket].push(y);
        this._br[bucket].push(r);
      };

      for (let c = 0; c < cols; c += 1) {
        const x = offsetX + c * EQ_PITCH;

        let baseAlpha = 0.22;
        if (c <= Math.floor(playhead)) baseAlpha = 0.95;
        else if (c === Math.floor(playhead) + 1) {
          const frac = playhead - Math.floor(playhead);
          const restAlpha = c <= bufferedCols ? 0.4 : 0.22;
          baseAlpha = restAlpha + (0.95 - restAlpha) * frac;
        } else if (c <= bufferedCols) baseAlpha = 0.4;

        const isHoverCol = hoverCol !== null && !this.scrubbing && Math.round(hoverCol) === c;
        if (isHoverCol) baseAlpha = Math.max(baseAlpha, 0.5);

        const isPlayed = c <= Math.ceil(playhead);
        push(x, baseY, isPlayed ? 1 : 0.8, baseAlpha);

        const hRows = heights[c];
        const wholeRows = Math.floor(hRows);
        const fracRow = hRows - wholeRows;

        for (let rIdx = 1; rIdx <= maxRows; rIdx += 1) {
          const ramp = 0.95 - (rIdx / maxRows) * (0.95 - 0.3);
          if (rIdx <= wholeRows) {
            push(x, baseY - rIdx * rowStep, 1.15, ramp);
          } else if (rIdx === wholeRows + 1 && fracRow > 0.06) {
            push(x, baseY - rIdx * rowStep, 1.15 * fracRow, ramp);
          } else if (isHoverCol && rIdx <= 5) {
            push(x, baseY - rIdx * rowStep, 1, 0.5 * (1 - rIdx * 0.12));
          }
        }

        const peakRow = Math.round(peaks[c]);
        if (peakRow > wholeRows + 1 && peakRow <= maxRows) {
          const peakAlpha = 0.95 - (peakRow / maxRows) * (0.95 - 0.3);
          push(x, baseY - peakRow * rowStep, 1.15, peakAlpha);
        }
      }

      const alphas = [0.22, 0.34, 0.48, 0.64, 0.8, 0.95];
      for (let b = 0; b < 6; b += 1) {
        const count = this._bx[b].length;
        if (!count) continue;
        ctx.fillStyle = `rgba(255,255,255,${alphas[b]})`;
        ctx.beginPath();
        for (let i = 0; i < count; i += 1) {
          const cx = this._bx[b][i];
          const cy = this._by[b][i];
          const cr = this._br[b][i];
          ctx.moveTo(cx + cr, cy);
          ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    },

    drawAllIcons() {
      this.drawSkipIcon("prevIcon", PREV_DOTS);
      this.drawSkipIcon("nextIcon", NEXT_DOTS);
      this.drawPlayIcon();
    },

    paintDots(ctx, dots, radius, scale, size) {
      const center = size / 2;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        const x = center + (d.x - center) * scale;
        const y = center + (d.y - center) * scale;
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    },

    drawPlayIcon() {
      const c = this.$refs.playIcon;
      if (!c) return;
      // 2x backing: the 0.62px dots vanish at 1x.
      const dpr = 2;
      const px = Math.round(40 * dpr);
      if (c.width !== px) {
        c.width = px;
        c.height = px;
      }
      const ctx = c.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 40, 40);
      ctx.fillStyle = "rgba(255,255,255,0.96)";

      const t = this._iconMorph;
      if (t < 1 && this._iconFrom) {
        ctx.globalAlpha = 1 - t;
        this.paintDots(ctx, this._iconFrom, 0.62, 1 - 0.05 * t, 40);
      }
      if (this._iconTo) {
        ctx.globalAlpha = t < 1 ? 0.2 + 0.8 * t : 1;
        this.paintDots(ctx, this._iconTo, 0.62, 0.95 + 0.05 * t, 40);
      }
      ctx.globalAlpha = 1;
    },

    drawSkipIcon(ref, dots) {
      const c = this.$refs[ref];
      if (!c) return;
      const dpr = 2;
      const px = Math.round(32 * dpr);
      if (c.width !== px) {
        c.width = px;
        c.height = px;
      }
      const ctx = c.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 32, 32);
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      this.paintDots(ctx, dots, 0.58, 1, 32);
    },

    ratioFromEvent(e) {
      const bar = this.$refs.seek;
      if (!bar) return 0;
      const rect = bar.getBoundingClientRect();
      if (!rect.width) return 0;
      return clamp01((e.clientX - rect.left) / rect.width);
    },

    seekStart(e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const r = this.ratioFromEvent(e);
      this.scrubbing = true;
      this._scrubRatio = r;
      this.scrubTime = r * this.duration;
      this.hoverTime = r * this.duration;
      this.hoverX = r * (this._progW || 0);
      this._hoverActive = true;
      this._displayPos = r;
      if (e.currentTarget.setPointerCapture) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      }
    },

    seekMove(e) {
      const r = this.ratioFromEvent(e);
      this.hoverX = r * (this._progW || 0);
      this.hoverTime = r * this.duration;
      this._hoverActive = true;
      if (this.scrubbing) {
        this._scrubRatio = r;
        this.scrubTime = r * this.duration;
        this._displayPos = r;
      }
    },

    seekEnd(e) {
      if (!this.scrubbing) return;
      try {
        if (e.currentTarget && e.currentTarget.hasPointerCapture && e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      const r = this.ratioFromEvent(e);
      this.scrubbing = false;
      this._displayPos = r;
      this.applySeek(r);
    },

    seekLeave() {
      this._hoverActive = false;
      if (!this.scrubbing) {
        this.hoverTime = null;
        this.hoverX = 0;
      }
    },

    seekKey(e) {
      const step = e.shiftKey ? 15 : 5;
      let next = null;
      if (e.key === "ArrowRight") next = (this._displayPos || 0) * this.duration + step;
      else if (e.key === "ArrowLeft") next = (this._displayPos || 0) * this.duration - step;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = this.duration;
      if (next === null) return;
      e.preventDefault();
      const r = this.duration > 0 ? clamp01(next / this.duration) : 0;
      this._displayPos = r;
      this.applySeek(r);
    },

    applySeek(r) {
      const dur = this.duration;
      if (!dur) return;
      const time = clamp(r * dur, 0, dur);
      const audio = window.__dmpAudio;
      if (audio) {
        try {
          audio.currentTime = time;
        } catch {}
      }
      musicState.currentTime = time;
      this.displaySeconds = Math.floor(time);
    },
  },
};
</script>

<style scoped>
.dmp {
  position: fixed;
  top: calc(var(--header-height, 3.5rem) + 8px);
  right: 16px;
  z-index: 10003;
  width: min(400px, calc(100vw - 24px));
  font-family: var(--body-font, "JetBrains Mono", ui-monospace, monospace);
  pointer-events: none;
}
.dmp * {
  box-sizing: border-box;
}

@keyframes dmpEq {
  0%,
  100% {
    transform: scaleY(0.45);
    opacity: 0.55;
  }
  50% {
    transform: scaleY(1);
    opacity: 1;
  }
}

/* FULL CARD */
.dmp-card {
  pointer-events: auto;
  position: absolute;
  top: 0;
  right: 0;
  width: 100%;
  max-height: calc(100svh - var(--header-height, 3.5rem) - 24px);
  overflow-y: auto;
  overflow-x: hidden;
  border-radius: 40px;
  background: #0b0b0b;
  color: #fff;
  container-type: inline-size;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.14),
    0 30px 60px rgba(0, 0, 0, 0.55);
  transform-origin: top right;
  will-change: transform, opacity;
  scrollbar-width: none;
}
.dmp-card::-webkit-scrollbar {
  display: none;
}

/* open / close */
.dmp-pop-enter-active {
  transition:
    opacity 0.3s ease,
    transform 0.42s cubic-bezier(0.22, 1.2, 0.36, 1);
}
.dmp-pop-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}
.dmp-pop-enter-from {
  opacity: 0;
  transform: translateY(-10px) scale(0.94);
}
.dmp-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.97);
}


.dmp-card__dither {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
  image-rendering: pixelated;
}
.dmp-card__body {
  position: relative;
  z-index: 1;
  padding: clamp(16px, 7cqw, 28px);
}

.dmp-card__close {
  position: absolute;
  top: 10px;
  right: 12px;
  z-index: 3;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.45);
  display: grid;
  place-items: center;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}
.dmp-card:hover .dmp-card__close,
.dmp-card__close:focus-visible {
  opacity: 1;
}
.dmp-card__close:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.dmp-card__close:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.65);
  outline-offset: 2px;
}

.dmp-card__head {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.dmp-card__thumb {
  width: 92px;
  height: 92px;
  flex: 0 0 92px;
  border-radius: 24px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.05);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
}
.dmp-card__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.dmp-card__thumb-fallback {
  display: grid;
  place-items: center;
  height: 100%;
  font-size: 28px;
  color: rgba(255, 255, 255, 0.35);
}

.dmp-card__meta {
  min-width: 0;
  flex: 1;
  padding-right: 14px;
}
.dmp-card__title {
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  font-family: inherit;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.01em;
  color: #fff;
}
.dmp-card__title.is-overflow {
  -webkit-mask-image: linear-gradient(
    to right,
    transparent 0,
    #000 16px,
    #000 calc(100% - 16px),
    transparent 100%
  );
  mask-image: linear-gradient(
    to right,
    transparent 0,
    #000 16px,
    #000 calc(100% - 16px),
    transparent 100%
  );
}
.dmp-card__title-inner {
  display: inline-block;
  white-space: nowrap;
}
.dmp-card__title-inner.is-scrolling {
  animation: dmpMarquee 13s linear infinite;
}
@keyframes dmpMarquee {
  0%,
  18% {
    transform: translateX(0);
  }
  34%,
  56% {
    transform: translateX(var(--dmp-shift, 0px));
  }
  72%,
  100% {
    transform: translateX(0);
  }
}
.dmp-card__artist {
  margin: 6px 0 0;
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1.2;
  color: rgba(255, 255, 255, 0.55);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dmp-card__seek {
  position: relative;
  width: 100%;
  height: 64px;
  margin-top: 24px;
  border-radius: 8px;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  outline: none;
}
.dmp-card__seek:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.7);
  outline-offset: 3px;
}
.dmp-card__dots {
  display: block;
  width: 100%;
  height: 64px;
}
.dmp-card__tip {
  position: absolute;
  top: -22px;
  transform: translateX(-50%);
  padding: 2px 6px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  background: rgba(20, 20, 20, 0.92);
  color: rgba(255, 255, 255, 0.95);
  font-family: inherit;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
}

.dmp-card__bottom {
  height: 64px;
  margin-top: 20px;
  display: grid;
  grid-template-columns: minmax(34px, 1fr) auto minmax(34px, 1fr);
  align-items: center;
}
.dmp-card__time {
  font-size: clamp(12px, 3.5cqw, 14px);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.72);
}
.dmp-card__time--right {
  justify-self: end;
}
.dmp-card__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(2px, 1.5cqw, 8px);
}

.dmp-skip {
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.12s ease;
}
.dmp-skip:hover {
  background: rgba(255, 255, 255, 0.06);
}
.dmp-skip:active {
  transform: scale(0.94);
}
.dmp-skip:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.65);
  outline-offset: 3px;
}
.dmp-skip:disabled {
  cursor: default;
}
.dmp-skip:disabled:hover {
  background: transparent;
}
.dmp-skip__icon {
  width: 32px;
  height: 32px;
  display: block;
  opacity: 0.55;
  transition: opacity 0.15s ease;
}
.dmp-skip:hover .dmp-skip__icon {
  opacity: 0.92;
}
.dmp-skip:disabled .dmp-skip__icon {
  opacity: 0.25;
}

.dmp-play {
  width: 64px;
  height: 64px;
  padding: 0;
  border: 0;
  border-radius: 22px;
  display: grid;
  place-items: center;
  cursor: pointer;
  background: radial-gradient(
      120% 90% at 50% 0%,
      rgba(255, 255, 255, 0.11) 0%,
      rgba(255, 255, 255, 0.03) 55%,
      rgba(0, 0, 0, 0.45) 100%
    ),
    #121214;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.14),
    inset 0 -2px 5px rgba(0, 0, 0, 0.65);
  transition: background-color 0.15s ease, transform 0.12s ease;
}
.dmp-play:hover {
  background: radial-gradient(
      120% 90% at 50% 0%,
      rgba(255, 255, 255, 0.16) 0%,
      rgba(255, 255, 255, 0.05) 55%,
      rgba(0, 0, 0, 0.45) 100%
    ),
    #161618;
}
.dmp-play:active {
  transform: scale(0.95);
}
.dmp-play:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.65);
  outline-offset: 3px;
}
.dmp-play__icon {
  width: 40px;
  height: 40px;
  display: block;
}

@media (max-width: 480px) {
  .dmp {
    right: 12px;
  }
  .dmp-card {
    border-radius: 32px;
  }
  .dmp-card__thumb {
    width: 76px;
    height: 76px;
    flex-basis: 76px;
    border-radius: 20px;
  }
  .dmp-card__title {
    font-size: 19px;
  }
  .dmp-card__close {
    opacity: 0.7;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dmp-pop-enter-active,
  .dmp-pop-leave-active,
  .dmp-card__title-inner.is-scrolling {
    transition: none;
    animation: none;
  }
}
</style>
