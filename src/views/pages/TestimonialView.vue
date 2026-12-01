<template>
    <section class="testimonial section" id="testimonial">
        <h2 class="section__title">{{ testimonials.title }}</h2>
        <span class="section__subtitle">{{ testimonials.subtitle }}</span>
        <span class="section__subtitle">{{ testimonials.note }}</span>

        <div class="tcol__wrap" ref="wrap" :class="{ 'is-paused': !inView || !!newId, 'is-highlight': !!newId }">
            <template v-if="ready">
            <div v-for="(col, ci) in columns" :key="ci + '-' + restart" class="tcol">
                <div class="tcol__track" :style="{ animationDuration: (Math.max(col.length, 3) * 4) + 's', '--shift': (-100 / groups(col)) + '%' }">
                    <div v-for="loop in groups(col)" :key="loop" class="tcol__group">
                        <div class="testimonial__content" :class="{ 'is-new': item.id && item.id === newId }" v-for="(item, i) in col" :key="item.id || 'd' + i">
                            <div class="testimonial__data">
                                <div class="testimonial__header">
                                    <img :src="item.image" class="testimonial__img" alt="" decoding="async">
                                    <div>
                                        <h3 class="testimonial__name">{{ item.name }}</h3>
                                        <span class="testimonial__client">{{ item.role }}</span>
                                    </div>
                                </div>
                                <div>
                                    <i class="uil uil-star testimonial__icon-star" v-for="n in item.rating" :key="n"></i>
                                </div>
                            </div>
                            <p class="testimonial__description">{{ item.text }}</p>
                        </div>
                    </div>
                </div>
            </div>
            </template>
        </div>
    </section>
</template>

<script>
import data from '../../data/portfolio.json'

export default {
    name: 'Testimonial',
    data() {
        return { testimonials: data.testimonials, live: [], restart: 0, newId: '', ready: false, inView: true, colCount: window.innerWidth < 768 ? 1 : window.innerWidth < 1024 ? 2 : 3 }
    },
    mounted() {
        this.onResize = () => { this.colCount = window.innerWidth < 768 ? 1 : window.innerWidth < 1024 ? 2 : 3 }
        window.addEventListener('resize', this.onResize)
        this.onAdded = e => {
            const r = e.detail
            this.live = [r, ...this.live.filter(x => x.id !== r.id)]
            this.restart++
            this.newId = r.id
            clearTimeout(this._nt)
            this._nt = setTimeout(() => { this.newId = '' }, 4000)
            try { const a = JSON.parse(localStorage.getItem('porto2_my_reviews') || '[]').filter(x => Date.now() - x.ts < 60000); a.push(r); localStorage.setItem('porto2_my_reviews', JSON.stringify(a.slice(-5))) } catch (err) {}
        }
        window.addEventListener('review:added', this.onAdded)
        const ctrl = new AbortController()
        const t = setTimeout(() => ctrl.abort(), 2500)
        fetch('/api/review', { signal: ctrl.signal }).then(r => r.ok ? r.json() : Promise.reject()).then(d => { if (Array.isArray(d.reviews)) this.live = d.reviews }).catch(() => {}).finally(() => {
            clearTimeout(t)
            try {
                const ids = new Set(this.live.map(r => r.id))
                const mine = JSON.parse(localStorage.getItem('porto2_my_reviews') || '[]').filter(r => Date.now() - r.ts < 60000 && !ids.has(r.id))
                if (mine.length) this.live = [...mine, ...this.live].sort((a, b) => b.ts - a.ts)
            } catch (err) {}
            this.ready = true
        })
        if ('IntersectionObserver' in window) {
            this._io = new IntersectionObserver(es => { this.inView = es[0].isIntersecting }, { rootMargin: '120px' })
            this._io.observe(this.$refs.wrap)
        }
    },
    beforeUnmount() { window.removeEventListener('resize', this.onResize); window.removeEventListener('review:added', this.onAdded); clearTimeout(this._nt); if (this._io) this._io.disconnect() },
    methods: {
        groups(col) { return Math.max(2, Math.ceil(800 / (Math.max(col.length, 1) * 170)) + 1) },
    },
    computed: {
        columns() {
            const n = this.colCount
            const base = this.testimonials.items || []
            const total = this.live.length
            const dcols = Array.from({ length: n }, () => [])
            base.forEach((d, i) => dcols[i % n].push(d))
            for (let k = 0; k < total; k++) dcols[k % n].pop()
            return dcols.map((dl, c) => [
                ...this.live.filter((_, i) => (total - 1 - i) % n === c),
                ...dl,
            ])
        }
    }
}
</script>

<style scoped>
.testimonial > .section__subtitle:first-of-type { margin-bottom: 0; }
.tcol__wrap {
    display: flex;
    justify-content: center;
    gap: 1.25rem;
    height: clamp(480px, 80vh, 740px);
    contain: layout;
    overflow-anchor: none;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, transparent, black 25%, black 75%, transparent);
    mask-image: linear-gradient(to bottom, transparent, black 25%, black 75%, transparent);
}
.tcol__wrap.is-highlight { -webkit-mask-image: none; mask-image: none; }
.tcol { width: 100%; max-width: 320px; overflow: hidden; }
.tcol__track { display: flex; flex-direction: column; animation: tcol-scroll linear infinite; -webkit-animation: tcol-scroll linear infinite; will-change: transform; }
.tcol__wrap.is-paused .tcol__track { animation-play-state: paused; -webkit-animation-play-state: paused; }
.tcol__group { display: flex; flex-direction: column; gap: 1.25rem; padding-bottom: 1.25rem; }
@keyframes tcol-scroll { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(0, var(--shift, -50%), 0); } }
@-webkit-keyframes tcol-scroll { to { -webkit-transform: translateY(var(--shift, -50%)); transform: translateY(var(--shift, -50%)); } }
@media (prefers-reduced-motion: reduce) { .tcol__track { animation-duration: 80s !important; -webkit-animation-duration: 80s !important; } }
.testimonial__content { margin-bottom: 0; }
.testimonial__content.is-new { position: relative; z-index: 2; animation: tnew 1.6s ease-out 2; }
@keyframes tnew {
  0%, 100% { box-shadow: 0 0 0 0 rgba(252, 211, 77, 0); }
  30% { box-shadow: 0 0 0 3px rgba(252, 211, 77, .9), 0 0 30px 8px rgba(252, 211, 77, .55); background: color-mix(in oklab, var(--bg-window) 88%, #fcd34d); }
}
</style>
