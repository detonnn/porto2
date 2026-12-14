<template>
  <section class="portfolio section" id="portfolio">
    <h2 class="section__title">{{ portfolio.title }}</h2>
    <span class="section__subtitle">{{ portfolio.subtitle }}</span>

    <div class="portofolio__container container">
      <div class="swipe-deck">
        <div
          v-for="(card, stackIndex) in visibleCards"
          :key="card._idx"
          class="swipe-card"
          :class="{ 'swipe-card--top': stackIndex === 0 }"
          :style="cardStyle(stackIndex)"
          @pointerdown="stackIndex === 0 && onPointerDown($event)"
          @pointermove="stackIndex === 0 && onPointerMove($event)"
          @pointerup="stackIndex === 0 && onPointerUp($event)"
          @pointercancel="stackIndex === 0 && onPointerUp($event)"
          @dragstart.prevent
        >
          <img
            :src="card.image"
            :alt="card.title"
            class="swipe-card__img"
            loading="lazy"
            decoding="async"
            draggable="false"
          />

          <div
            class="swipe-card__data"
            :style="{ pointerEvents: dragging ? 'none' : 'auto' }"
          >
            <p v-if="card.badge" class="swipe-card__tag">
              <span class="swipe-card__badge">{{ card.badge }}</span>
              Currently in progress
            </p>
            <h3 class="portofolio__title">{{ card.title }}</h3>
            <p class="portofolio__description">{{ card.description }}</p>
            <a
              :href="card.url"
              target="_blank"
              rel="noopener"
              class="button button--flex button--small portofolio__button"
            >
              Demo
              <i class="uil uil-arrow-right button__icon"></i>
            </a>
          </div>

          <div
            v-if="stackIndex === 0"
            class="swipe-card__stamp swipe-card__stamp--next"
            :style="{ opacity: nextOpacity }"
          >
            NEXT
          </div>
          <div
            v-if="stackIndex === 0"
            class="swipe-card__stamp swipe-card__stamp--back"
            :style="{ opacity: backOpacity }"
          >
            BACK
          </div>
        </div>
      </div>
    </div>

    <div class="swipe-controls">
      <button
        type="button"
        class="swipe-btn"
        aria-label="Previous project"
        @click="triggerThrow('left')"
      >
        <i class="uil uil-angle-left-b swiper-portofolio-icon"></i>
      </button>

      <div class="swipe-dots">
        <span
          v-for="(item, i) in portfolio.items"
          :key="i"
          class="swipe-dot"
          :class="{ 'swipe-dot--active': i === activeIndex }"
        ></span>
      </div>

      <button
        type="button"
        class="swipe-btn"
        aria-label="Next project"
        @click="triggerThrow('right')"
      >
        <i class="uil uil-angle-right-b swiper-portofolio-icon"></i>
      </button>
    </div>
  </section>
</template>

<script>
import data from "../../data/portfolio.json";

export default {
  name: "Portfolio",
  data() {
    return {
      portfolio: data.portfolio,
      queue: data.portfolio.items.map((item, i) => ({ ...item, _idx: i })),
      dragging: false,
      startX: 0,
      startY: 0,
      deltaX: 0,
      deltaY: 0,
      throwing: null,
      threshold: 110,
    };
  },
  computed: {
    visibleCards() {
      const n = Math.min(3, this.queue.length);
      return this.queue.slice(0, n);
    },
    activeIndex() {
      return this.queue[0] ? this.queue[0]._idx : 0;
    },
    nextOpacity() {
      if (this.throwing) return 0;
      return Math.min(Math.max(-this.deltaX / this.threshold, 0), 1);
    },
    backOpacity() {
      if (this.throwing) return 0;
      return Math.min(Math.max(this.deltaX / this.threshold, 0), 1);
    },
  },
  methods: {
    cardStyle(stackIndex) {
      if (stackIndex === 0) {
        let dx = 0,
          dy = 0,
          rotate = 0,
          opacity = 1,
          transition = "none";
        if (this.throwing) {
          if (this.throwing === "down") {
            dy = 560;
            rotate = 0;
          } else {
            dx = this.throwing === "left" ? -520 : 520;
            rotate = this.throwing === "left" ? -18 : 18;
          }
          opacity = 0;
          transition = "transform 0.35s ease, opacity 0.35s ease";
        } else if (this.dragging) {
          dx = this.deltaX;
          dy = this.deltaY * 0.15;
          rotate = this.deltaX / 18;
          transition = "none";
        } else {
          transition = "transform 0.25s ease";
        }
        return {
          transform: `translate3d(${dx}px, ${dy}px, 0) rotate(${rotate}deg)`,
          opacity,
          transition,
          zIndex: 10,
          cursor: this.dragging ? "grabbing" : "grab",
        };
      }
      const scale = 1 - stackIndex * 0.04;
      const offsetY = stackIndex * 10;
      return {
        transform: `translate3d(0, ${offsetY}px, 0) scale(${scale})`,
        opacity: 1 - stackIndex * 0.3,
        transition: "none",
        zIndex: 10 - stackIndex,
      };
    },
    onPointerDown(e) {
      if (this.throwing || this.dragging) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest("a, button")) return;
      this.dragging = true;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.deltaX = 0;
      this.deltaY = 0;
      this._pid = e.pointerId;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    },
    onPointerMove(e) {
      if (!this.dragging || e.pointerId !== this._pid) return;
      this._mx = e.clientX;
      this._my = e.clientY;
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        if (!this.dragging) return;
        this.deltaX = this._mx - this.startX;
        this.deltaY = this._my - this.startY;
      });
    },
    onPointerUp(e) {
      if (!this.dragging || e.pointerId !== this._pid) return;
      this.dragging = false;
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      if (e.type !== "pointercancel") {
        this.deltaX = e.clientX - this.startX;
        this.deltaY = e.clientY - this.startY;
      }
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
      if (e.type === "pointercancel") {
        this.deltaX = 0;
        this.deltaY = 0;
        return;
      }
      if (this.deltaX <= -this.threshold) {
        this.commitThrow("left");
      } else if (this.deltaX >= this.threshold) {
        this.commitThrow("right");
      } else {
        this.deltaX = 0;
        this.deltaY = 0;
      }
    },
    triggerThrow(direction) {
      if (this.throwing || this.dragging) return;
      this.commitThrowDown(direction === "right");
    },
    commitThrowDown(forward) {
      this.throwing = "down";
      setTimeout(() => {
        if (forward) {
          this.queue.push(this.queue.shift());
        } else {
          this.queue.unshift(this.queue.pop());
        }
        this.throwing = null;
        this.deltaX = 0;
        this.deltaY = 0;
      }, 350);
    },
    commitThrow(direction) {
      this.throwing = direction;
      setTimeout(() => {
        if (direction === "left") {
          this.queue.push(this.queue.shift());
        } else {
          this.queue.unshift(this.queue.pop());
        }
        this.throwing = null;
        this.deltaX = 0;
        this.deltaY = 0;
      }, 350);
    },
  },
};
</script>

<style scoped>
.portfolio {
  overflow: hidden;
}
@supports (overflow: clip) {
  .portfolio {
    overflow: clip;
  }
}

.swipe-deck {
  position: relative;
  width: 100%;
  max-width: 1000px;
  height: 470px;
  margin: 0 auto;
  touch-action: pan-y;
  overscroll-behavior: none;
  overscroll-behavior-x: none;
  isolation: isolate;
  overflow: visible;
  padding: 12px 14px 28px;
  box-sizing: border-box;
}

.swipe-card {
  position: absolute;
  inset: 12px 14px 28px 14px;
  display: grid;
  grid-template-columns: 1fr;
  align-items: stretch;
  background: var(--bg-window);
  border: 1px solid var(--border);
  border-radius: 14px;
  overflow: hidden;
  will-change: transform, opacity;
  user-select: none;
  box-shadow: 0 12px 28px var(--shadow-color), 0 4px 12px rgba(0,0,0,0.08);
}

.swipe-card--top {
  cursor: grab;
  touch-action: pan-y;
}

.swipe-card__img {
  width: 100%;
  height: 220px;
  object-fit: cover;
  border-bottom: 1px solid var(--border);
  filter: grayscale(0.2);
  pointer-events: none;
}

.swipe-card__tag {
  margin: 0 0 0.15rem;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.72rem;
  font-family: var(--font-mono, monospace);
  color: var(--green, #7ee787);
  letter-spacing: 0.02em;
}

.swipe-card__badge {
  display: inline-block;
  padding: 0.18rem 0.5rem;
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--bg-window, #0d1117);
  background: var(--green, #7ee787);
  border-radius: 4px;
  line-height: 1.4;
}

.swipe-card__data {
  padding: 2rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 0.6rem;
  overflow: hidden;
}

.swipe-card__data .portofolio__title {
  font-size: 1.35rem;
  line-height: 1.3;
}

.swipe-card__data .portofolio__description {
  font-size: 0.95rem;
  line-height: 1.7;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.swipe-card__stamp {
  position: absolute;
  top: 1.2rem;
  padding: 0.2rem 0.7rem;
  border: 3px solid;
  border-radius: 6px;
  font-weight: var(--font-semi-bold);
  font-size: var(--small-font-size);
  letter-spacing: 0.08em;
  pointer-events: none;
}

.swipe-card__stamp--next {
  right: 1rem;
  color: var(--green);
  border-color: var(--green);
  transform: rotate(12deg);
}

.swipe-card__stamp--back {
  left: 1rem;
  color: var(--red);
  border-color: var(--red);
  transform: rotate(-12deg);
}

.swipe-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  margin-top: 1.2rem;
}

.swipe-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  background: var(--bg-elev);
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
}

.swipe-dots {
  display: flex;
  gap: 0.4rem;
}

.swipe-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-dim);
}

.swipe-dot--active {
  background: var(--green);
}

@media screen and (min-width: 768px) {
  .swipe-deck {
    height: 490px;
  }
  .swipe-card {
    grid-template-columns: 1.15fr 1fr;
    align-items: stretch;
  }
  .swipe-card__img {
    height: 100%;
    min-height: 460px;
    border-bottom: none;
    border-right: 1px solid var(--border);
  }
  .swipe-card__data {
    padding: 2.5rem 2.2rem;
  }
  .swipe-card__data .portofolio__description {
    line-clamp: 6;
    -webkit-line-clamp: 6;
  }
}
</style>
