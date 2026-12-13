<template>
    <section class="github section" id="github">
        <h2 class="section__title">{{ meta.title }}</h2>
        <span class="section__subtitle">{{ meta.subtitle }}</span>

        <div class="github__container container">
            <div class="github__window term-window">
                <div class="term-window__bar">
                    <span class="term-window__title"><i class="uil uil-github"></i> contributions @{{ username }}</span>
                </div>
                <div class="term-window__body gh-body">
                    <p class="github__cmd prompt">
                        <span class="user">ibnu</span><span class="at">@</span><span class="host">github</span><span class="sym">:</span><span class="path">~</span><span class="sym">$</span>
                        <span class="cmd">gh contributions --year last</span>
                    </p>

                    <div v-if="loading" class="gh-skeleton">
                        <div class="gh-skeleton__row" v-for="n in 4" :key="n"></div>
                    </div>

                    <div v-else-if="error" class="github__fallback">
                        <p class="comment">live api unreachable — rendering cached chart</p>
                        <img :src="'https://ghchart.rshah.org/3ee07f/' + username" :alt="username + ' github contribution chart'">
                        <button type="button" class="button button--flex" style="margin-top:.75rem" @click="fetchContributions">retry</button>
                    </div>

                    <div v-else class="gh-calendar" :class="{ 'gh-calendar--game': gameActive }" :style="gameActive ? gameBgStyle : null">
                        <div class="gh-scroll" :class="{ 'gh-scroll--game': gameActive }" ref="scrollBox">
                            <svg :width="svgWidth" :height="svgHeight" :viewBox="`0 0 ${svgWidth} ${svgHeight}`" class="gh-svg">
                                <text
                                    v-for="m in visibleMonthLabels"
                                    :key="'m-' + m.label + m.weekIndex"
                                    :x="m.weekIndex * step"
                                    y="10"
                                    class="gh-month-label"
                                >{{ m.label }}</text>

                                <rect
                                    v-for="cell in flatCells"
                                    :key="cell.key"
                                    :id="cell.id"
                                    :x="cell.x"
                                    :y="cell.y"
                                    :width="cellSize"
                                    :height="cellSize"
                                    :rx="cellRx"
                                    :fill="cell.fill"
                                    class="gh-cell"
                                    @mouseenter="showTooltip(cell, $event)"
                                    @mouseleave="hideTooltip"
                                />
                            </svg>

                            <transition name="gh-game">
                                <github-game v-if="gameActive" :weeks="weeks" :byDate="byDate" :colors="colors" :step="step" :cellSize="cellSize" :monthLabelHeight="monthLabelHeight" :svgWidth="svgWidth" :svgHeight="svgHeight" :isLight="isLight" :gameLevel="gameLevel" @level-up="onGameLevelUp" @achievement="gameAchievement=$event" />
                            </transition>

                            <div
                                v-if="tooltip.visible"
                                class="gh-tooltip"
                                :class="'gh-tooltip--' + tooltip.align"
                                :style="{ left: tooltip.x + 'px', top: tooltip.y + 'px' }"
                            >{{ tooltip.text }}</div>
                        </div>

                        <div class="gh-footer">
                            <div class="gh-legend">
                                <span>less</span>
                                <svg v-for="lvl in [0, 1, 2, 3, 4]" :key="'lg' + lvl" width="12" height="12">
                                    <rect width="12" height="12" :rx="cellRx" :fill="colors['level' + lvl]" />
                                </svg>
                                <span>more</span>

                                <div class="gh-gamewrap">
                                    <span class="gh-gamewrap__label">Game Mode</span>
                                    <button class="gh-switch" :class="{ 'gh-switch--on': gameActive }" @click="toggleGame" type="button">
                                        <span class="gh-switch__knob"></span>
                                    </button>
                                    <span v-if="gameActive || gameLevel > 0" class="gh-level">Lv.{{ gameLevel }}</span>
                                    <button v-if="gameLevel > 0" class="gh-reset" @click="resetGameLevel" type="button" title="Reset level ke 0">Reset</button>
                                </div>
                                <div v-if="gameAchievement" class="gh-achievement">{{ gameAchievement }}</div>
                            </div>

                            <a :href="'https://github.com/' + username" target="_blank" class="gh-stats">
                                <span class="gh-user">{{ username }}</span> contributed
                                <span class="gh-total">{{ total.toLocaleString() }}</span> this year on
                                <span class="gh-gh">GitHub</span>
                            </a>
                        </div>
                    </div>

                    <div v-if="logCommits.length" class="gh-log">
                        <p class="github__cmd prompt">
                            <span class="user">{{ username }}</span><span class="at">@</span><span class="host">github</span><span class="sym">:</span><span class="path">{{ logPath }}</span><span class="sym">$</span>
                            <span class="cmd">{{ logCommand }}</span>
                        </p>
                        <ul class="gh-log__list">
                            <li v-for="(c, i) in previewCommits" :key="c.repo + c.sha + i">
                                <a :href="c.url" target="_blank" rel="noopener" class="gh-log__line">
                                    <span class="gh-log__sha">{{ c.sha }}</span>
                                    <span v-if="logMultiRepo" class="gh-log__repo">({{ c.repo }})</span>
                                    <span class="gh-log__msg">{{ c.message }}</span>
                                    <span class="gh-log__time"># {{ timeAgo(c.date) }}</span>
                                </a>
                            </li>
                        </ul>
                        <div v-if="extraCommits.length" class="gh-log__collapse" :class="{ 'gh-log__collapse--open': showAllCommits }" :aria-hidden="!showAllCommits">
                            <div class="gh-log__collapse-inner">
                                <ul class="gh-log__list gh-log__list--extra">
                                    <li v-for="(c, i) in extraCommits" :key="c.repo + c.sha + 'e' + i">
                                        <a :href="c.url" target="_blank" rel="noopener" class="gh-log__line" :tabindex="showAllCommits ? 0 : -1">
                                            <span class="gh-log__sha">{{ c.sha }}</span>
                                            <span v-if="logMultiRepo" class="gh-log__repo">({{ c.repo }})</span>
                                            <span class="gh-log__msg">{{ c.message }}</span>
                                            <span class="gh-log__time"># {{ timeAgo(c.date) }}</span>
                                        </a>
                                    </li>
                                </ul>
                            </div>
                        </div>
                        <button v-if="extraCommits.length" type="button" class="gh-log__more" @click="showAllCommits = !showAllCommits">
                            {{ showAllCommits ? '-- show less --' : `-- see all (${extraCommits.length}) --` }}
                        </button>
                    </div>

                    <a :href="'https://github.com/' + username" target="_blank" class="button button--flex github__btn">
                        view --profile <i class="uil uil-external-link-alt button__icon"></i>
                    </a>
                    <img src="frontend/assets/img/kitty.gif" alt="" aria-hidden="true" class="gh-kitty" loading="lazy" decoding="async">
                </div>
            </div>
        </div>
    </section>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import data from '../../data/portfolio.json'
const GithubGame = defineAsyncComponent(() => import('../../components/GithubGame.vue'))

const MAX_CELL_LEVEL = 4
const MAX_GAME_LEVEL = 5

const DARK_COLORS = {
    level0: '#333333',
    level1: '#0e2f4a',
    level2: '#3a9ad9',
    level3: '#5ab0e6',
    level4: '#7ec8e3',
}
const LIGHT_COLORS = {
    level0: 'rgba(0,0,0,0.06)',
    level1: '#a3d4f0',
    level2: '#5ab0e6',
    level3: '#3a9ad9',
    level4: '#1e3a5f',
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseDate(str) {
    const [y, m, d] = str.split('-').map(Number)
    return new Date(y, m - 1, d)
}
function formatDate(date) {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}
function addDays(date, days) {
    const d = new Date(date)
    d.setDate(d.getDate() + days)
    return d
}

export default {
    name: 'Github',
    components: { GithubGame },
    data() {
        return {
            meta: data.github,
            username: data.profile.username,
            loading: true,
            error: false,
            weeks: [],
            monthLabels: [],
            gridStart: '',
            resolvedEnd: '',
            byDate: {},
            total: 0,
            latest: null,
            recentCommits: [],
            recentDays: 3,
            showAllCommits: false,
            LOG_PREVIEW: 5,
            isLight: false,
            gameActive: false,
            gameLevel: (() => { try { const v = localStorage.getItem('gh_gameLevel'); const n = parseInt(v||'0',10); return Number.isFinite(n) ? Math.min(MAX_GAME_LEVEL, Math.max(0,n)) : 0 } catch(e){ return 0 } })(),
            gameAchievement: '',
            cellSize: 12,
            cellGap: 3,
            tooltip: { visible: false, text: '', align: 'center', x: 0, y: 0 },
            _observer: null,
        }
    },
    computed: {
        logCommits() {
            if (this.recentCommits.length) return this.recentCommits
            return this.latest && this.latest.message && this.latest.url ? [this.latest] : []
        },
        previewCommits() {
            return this.logCommits.slice(0, this.LOG_PREVIEW)
        },
        extraCommits() {
            return this.logCommits.slice(this.LOG_PREVIEW)
        },
        logMultiRepo() {
            return new Set(this.logCommits.map((c) => c.repo)).size > 1
        },
        logPath() {
            return this.logMultiRepo || !this.logCommits.length ? '~' : '~/' + this.logCommits[0].repo
        },
        logCommand() {
            return this.recentCommits.length
                ? `git log --since="${this.recentDays} days ago" --oneline`
                : 'git log -1 --oneline'
        },
        colors() {
            return this.isLight ? LIGHT_COLORS : DARK_COLORS
        },
        step() {
            return this.cellSize + this.cellGap
        },
        cellRx() {
            return this.cellSize * 0.2
        },
        monthLabelHeight() {
            return this.gameActive ? 0 : 20
        },
        spaceTheme() {
            return this.isLight
                ? { bg: '#ffffff', star: '#000000', ship: '#0369a1' }
                : { bg: '#000000', star: '#ffffff', ship: '#38bdf8' }
        },
        gameBgStyle() {
            return this.isLight
                ? { backgroundColor: '#ffffff', borderColor: '#c4cdda' }
                : { backgroundColor: '#000000', borderColor: '#262626' }
        },
        svgWidth() {
            return this.weeks.length ? this.weeks.length * this.step - this.cellGap : 0
        },
        svgHeight() {
            return this.monthLabelHeight + 7 * this.step - this.cellGap
        },
        visibleMonthLabels() {
            if (this.gameActive) return []
            const byWeek = new Map()
            this.monthLabels.forEach(({ label, weekIndex }) => byWeek.set(weekIndex, label))
            const entries = Array.from(byWeek.entries())
            const valid = []
            for (let i = 0; i < entries.length; i++) {
                const current = entries[i]
                const next = entries[i + 1]
                if (i === 0 && next && next[0] - current[0] < 3) continue
                const last = valid[valid.length - 1]
                if (last && current[0] - last[0] < 3) continue
                valid.push(current)
            }
            return valid.map(([weekIndex, label]) => ({ weekIndex, label }))
        },
        flatCells() {
            const cells = []
            this.weeks.forEach((week, wi) => {
                week.forEach((date, di) => {
                    const entry = date ? this.byDate[date] : undefined
                    const level = entry ? entry.level : 0
                    cells.push({
                        key: wi + '-' + di,
                        id: date ? ('gh-cell-' + date) : undefined,
                        date,
                        count: entry ? entry.count : 0,
                        x: wi * this.step,
                        y: this.monthLabelHeight + di * this.step,
                        fill: this.colors['level' + level],
                    })
                })
            })
            return cells
        },
    },
    mounted() {
        this.checkTheme()
        this._observer = new MutationObserver(this.checkTheme)
        this._observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })
        if (window.onSiteReady) window.onSiteReady(() => this.fetchContributions())
        else this.fetchContributions()
        window.addEventListener('storage', this.checkStorageLevel)
        this._retryIfFailed = () => { if (this.error && !this.loading) this.fetchContributions() }
        window.addEventListener('online', this._retryIfFailed)
        document.addEventListener('visibilitychange', this._retryIfFailed)
    },
    beforeUnmount() {
        if (this._observer) this._observer.disconnect()
        window.removeEventListener('storage', this.checkStorageLevel)
        window.removeEventListener('online', this._retryIfFailed)
        document.removeEventListener('visibilitychange', this._retryIfFailed)
    },
    methods: {
         checkStorageLevel(e) {
             if (e.key === 'gh_gameLevel') {
                 const n = parseInt(e.newValue || '0', 10)
                 if (Number.isFinite(n)) this.gameLevel = Math.min(MAX_GAME_LEVEL, Math.max(0, n))
             }
         },
          checkTheme() {
              this.isLight = document.body.classList.contains('light-theme')
          },
        applyContributions(json) {
            const days = json.contributions || []
            if (!days.length) throw new Error('no data')
            this.total = (json.total && json.total.lastYear != null)
                ? json.total.lastYear
                : days.reduce((acc, d) => acc + (d.count || 0), 0)
            this.latest = json.latest || null
            this.recentCommits = Array.isArray(json.recentCommits) ? json.recentCommits : []
            if (json.recentDays) this.recentDays = json.recentDays
            const byDate = {}
            days.forEach((d) => {
                byDate[d.date] = { level: Math.min(MAX_CELL_LEVEL, Math.max(0, d.level)), count: d.count }
            })
            this.byDate = byDate
            const start = parseDate(days[0].date)
            const end = parseDate(days[days.length - 1].date)
            this.resolvedEnd = formatDate(end)
            this.weeks = []; this.monthLabels = []
            this.buildGrid(start, end)
        },
        async fetchJson(attempts = 3) {
            const urls = [
                `/api/contributions?username=${encodeURIComponent(this.username)}`,
                `https://github-contributions-api.jogruber.de/v4/${this.username}?y=last`,
            ]
            let lastErr
            for (const url of urls) {
                for (let i = 0; i < attempts; i++) {
                    const ctrl = new AbortController()
                    const tm = setTimeout(() => ctrl.abort(), 8000 + i * 4000)
                    try {
                        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' })
                        if (!res.ok) throw new Error('bad response')
                        return await res.json()
                    } catch (e) {
                        lastErr = e
                        if (url.startsWith('/api/')) break
                        await new Promise((r) => setTimeout(r, 600 * (i + 1)))
                    } finally {
                        clearTimeout(tm)
                    }
                }
            }
            throw lastErr
        },
        scrollCalendarEnd() {
            this.$nextTick(() => {
                if (this.$refs.scrollBox) this.$refs.scrollBox.scrollLeft = this.$refs.scrollBox.scrollWidth
            })
        },
        async fetchContributions() {
            const CACHE_KEY = 'gh_contrib_cache_v1'
            this.error = false
            let hasCache = false
            try {
                const raw = localStorage.getItem(CACHE_KEY)
                if (raw) {
                    this.applyContributions(JSON.parse(raw))
                    hasCache = true
                    this.loading = false
                    this.scrollCalendarEnd()
                }
            } catch (e) { hasCache = false }
            if (!hasCache) this.loading = true
            try {
                const json = await this.fetchJson()
                this.applyContributions(json)
                try { localStorage.setItem(CACHE_KEY, JSON.stringify(json)) } catch (e) {}
                this.error = false
            } catch (e) {
                if (!hasCache) this.error = true
            } finally {
                this.loading = false
                this.scrollCalendarEnd()
            }
        },
        buildGrid(start, end) {
            const offset = start.getDay()
            const gridStart = addDays(start, -offset)
            this.gridStart = formatDate(gridStart)

            const weeks = []
            const monthLabels = []
            let current = new Date(gridStart)
            let weekIndex = 0
            let lastMonth = -1

            while (current <= end || (weeks.length && weeks[weeks.length - 1].length < 7)) {
                const week = []
                for (let d = 0; d < 7; d++) {
                    const dateStr = formatDate(current)
                    const inRange = current >= start && current <= end
                    week.push(inRange ? dateStr : null)
                    if (inRange && current.getMonth() !== lastMonth) {
                        lastMonth = current.getMonth()
                        monthLabels.push({ label: MONTH_NAMES[current.getMonth()], weekIndex })
                    }
                    current = addDays(current, 1)
                }
                weeks.push(week)
                weekIndex++
                if (current > end) break
            }

            this.weeks = weeks
            this.monthLabels = monthLabels
        },
        showTooltip(cell, evt) {
            if (!cell.date || this.gameActive) return
            const d = parseDate(cell.date)
            const label = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
            const count = cell.count || 0
            const rect = evt.target.getBoundingClientRect()
            const vw = window.innerWidth
            let align = 'center'
            if (rect.left < 80) align = 'left'
            else if (vw - rect.right < 80) align = 'right'
            this.tooltip = {
                visible: true,
                text: count === 0 ? `No contributions on ${label}.` : `${count} contribution${count !== 1 ? 's' : ''} on ${label}.`,
                align,
                x: align === 'left' ? rect.left : align === 'right' ? rect.right : rect.left + rect.width / 2,
                y: rect.top,
            }
        },
        hideTooltip() {
            this.tooltip.visible = false
        },
        timeAgo(iso) {
            const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
            if (diff < 60) return 'just now'
            if (diff < 3600) return Math.floor(diff / 60) + 'm ago'
            if (diff < 86400) return Math.floor(diff / 3600) + 'h ago'
            return Math.floor(diff / 86400) + 'd ago'
        },
        toggleGame() {
            this.gameActive = !this.gameActive
            if (this.gameActive) {
                this.gameAchievement = ''
                try {
                    ["shoot","level"].forEach((k) => {
                        const a = new Audio('/frontend/assets/audio/' + k + '.MP3');
                        a.volume = 0; a.play().then(() => { a.pause(); a.currentTime = 0; }).catch(()=>{});
                    });
                } catch(e) {}
            } else {
                this.gameAchievement = ''
                this.weeks.forEach((week) => week.forEach((date) => {
                    if (!date) return
                    const rect = document.getElementById('gh-cell-' + date)
                    if (rect) {
                        rect.style.opacity = '1'
                        rect.style.pointerEvents = 'auto'
                        const lvl = (this.byDate[date] && this.byDate[date].level) || 0
                        rect.setAttribute('fill', this.colors['level' + lvl])
                    }
                }))
            }
        },
        onGameLevelUp(n) {
            this.gameLevel = n
            try { localStorage.setItem('gh_gameLevel', String(n)) } catch(e){}
        },
        resetGameLevel() {
            this.gameLevel = 0
            this.gameAchievement = ''
            try { localStorage.removeItem('gh_gameLevel') } catch(e){}
            if (this.gameActive) {
                this.weeks.forEach((week) => week.forEach((date) => {
                    if (!date) return
                    const lvl = (this.byDate[date] && this.byDate[date].level) || 0
                    const rect = document.getElementById('gh-cell-' + date)
                    if (rect) {
                        rect.setAttribute('fill', this.colors['level' + lvl])
                        rect.style.opacity = '1'
                        rect.style.pointerEvents = 'auto'
                    }
                }))
            }
        },

    },
}
</script>

<style scoped>
.gh-body { position: relative; padding-bottom: 56px; overflow: hidden; }
.gh-skeleton__row { height: 12px; margin-bottom: 6px; border-radius: 4px; background: var(--bg-elev); opacity: .5; animation: gh-pulse 1.4s ease-in-out infinite; }
@keyframes gh-pulse { 0%, 100% { opacity: .35; } 50% { opacity: .7; } }

.gh-calendar {
    width: fit-content;
    max-width: 100%;
    border-radius: 6px;
    border: 1px solid transparent;
    transition: background-color .65s cubic-bezier(0.22, 1, 0.36, 1), border-color .65s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .65s cubic-bezier(0.22, 1, 0.36, 1);
}
.gh-scroll {
    position: relative;
    overflow-x: auto;
    overflow-y: visible;
    scrollbar-width: none;
    padding-bottom: 0;
    transition: padding-bottom .65s cubic-bezier(0.22, 1, 0.36, 1);
}
.gh-scroll--game { padding-bottom: 80px; }
.gh-scroll::-webkit-scrollbar { display: none; }
.gh-svg { overflow: visible; transition: opacity .65s cubic-bezier(0.22, 1, 0.36, 1); }
.gh-month-label { font-size: 10px; fill: var(--text-dim); transition: opacity .45s ease; }
.gh-calendar--game .gh-month-label { opacity: 0; }
.gh-cell { transition: opacity .1s ease, fill .45s ease; }
.gh-cell:hover { stroke: var(--text-dim); stroke-width: 1px; }

.gh-game-canvas { position: absolute; top: 0; left: 0; z-index: 2; cursor: crosshair; }
.gh-game-enter-active { transition: opacity .55s cubic-bezier(0.22, 1, 0.36, 1), transform .55s cubic-bezier(0.22, 1, 0.36, 1); }
.gh-game-leave-active { transition: opacity .45s ease, transform .45s ease; }
.gh-game-enter-from { opacity: 0; transform: scale(0.98); }
.gh-game-enter-to { opacity: 1; transform: scale(1); }
.gh-game-leave-from { opacity: 1; transform: scale(1); }
.gh-game-leave-to { opacity: 0; transform: scale(1.02); }

.gh-tooltip {
    position: fixed; z-index: 50; transform: translate(-50%, calc(-100% - 8px));
    background: #24292e; color: #fff; font-size: 11px; font-weight: 600;
    padding: 4px 8px; border-radius: 4px; white-space: nowrap; pointer-events: none;
}
.gh-tooltip--left { transform: translate(0, calc(-100% - 8px)); }
.gh-tooltip--right { transform: translate(-100%, calc(-100% - 8px)); }

.gh-footer { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-top: .9rem; flex-wrap: wrap; }
.gh-legend { display: flex; align-items: center; gap: 4px; font-size: var(--smaller-font-size); color: var(--text-dim); flex-wrap: wrap; }

.gh-gamewrap { display: flex; align-items: center; gap: 8px; margin-left: 14px; padding-left: 14px; border-left: 1px solid var(--border); flex-wrap: wrap; }
@media (max-width: 480px) {
  .gh-footer { flex-direction: column; align-items: flex-start; gap: 0.6rem; }
  .gh-legend { width: 100%; }
  .gh-gamewrap { margin-left: 0; padding-left: 0; border-left: none; width: 100%; }
  .gh-stats { width: 100%; }
}
.gh-gamewrap__label { font-size: 11px; color: var(--text-dim); }
.gh-switch {
    position: relative; width: 34px; height: 18px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--bg-elev-2);
    box-shadow: 0 0 0 1px rgba(255,255,255,.03) inset;
    cursor: pointer; padding: 2px; transition: background .2s ease, border-color .2s ease;
}
.gh-switch:hover { border-color: var(--text-dim); }
.gh-switch--on { background: var(--green); border-color: var(--green); }
.gh-switch__knob {
    display: block; width: 12px; height: 12px; border-radius: 50%;
    background: var(--text-dim); box-shadow: 0 1px 2px rgba(0,0,0,.4);
    transition: transform .2s ease, background .2s ease;
}
.gh-switch--on .gh-switch__knob { transform: translateX(16px); background: var(--bg); }

.gh-stats { font-size: var(--small-font-size); color: var(--text-dim); text-decoration: none; }
.gh-user { font-weight: 700; color: var(--text); }
.gh-total { font-weight: 700; color: var(--green); }
.gh-gh { font-weight: 600; color: var(--text); text-decoration: underline; }

.gh-level { font-size: 11px; font-weight: 700; color: var(--green); background: var(--bg-elev); border: 1px solid var(--border); padding: 2px 6px; border-radius: 6px; }
.gh-reset { font-size: 11px; color: var(--text-dim); background: transparent; border: 1px solid var(--border); padding: 2px 7px; border-radius: 6px; cursor: pointer; transition: 0.2s; }
.gh-reset:hover { color: var(--text); border-color: var(--text-dim); }

.gh-log { margin-top: 1.25rem; }
.gh-log__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .2rem; }
.gh-log__list--extra {
    padding-top: .2rem;
    max-height: 220px;
    overflow-y: auto;
    padding-right: 6px;
    scrollbar-width: thin;
    scrollbar-color: var(--border) transparent;
}
.gh-log__list--extra::-webkit-scrollbar { width: 5px; }
.gh-log__list--extra::-webkit-scrollbar-track { background: transparent; }
.gh-log__list--extra::-webkit-scrollbar-thumb { background: var(--border); border-radius: 999px; }
.gh-log__list--extra::-webkit-scrollbar-thumb:hover { background: var(--text-dim); }
.gh-log__collapse {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition: grid-template-rows .34s cubic-bezier(0.22, 1, 0.36, 1), opacity .25s ease;
}
.gh-log__collapse--open {
    grid-template-rows: 1fr;
    opacity: 1;
}
.gh-log__collapse-inner { overflow: hidden; min-height: 0; }
.gh-log__repo { color: var(--text-dim); flex-shrink: 0; }
.gh-log__more {
    margin-top: .5rem;
    padding: 0;
    background: none;
    border: 0;
    font: inherit;
    font-size: var(--smaller-font-size);
    color: var(--text-dim);
    cursor: pointer;
}
.gh-log__more:hover { color: var(--text); }
.gh-log__line {
    display: flex;
    align-items: baseline;
    gap: .6ch;
    min-width: 0;
    font-size: var(--small-font-size);
    color: var(--text);
    text-decoration: none;
}
.gh-log__sha { color: var(--amber); flex-shrink: 0; }
.gh-log__msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh-log__time { color: var(--text-dim); flex-shrink: 0; }
.gh-log__line:hover .gh-log__msg { text-decoration: underline; text-underline-offset: 3px; }
.gh-achievement { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: var(--green); color: var(--bg); font-size: 13px; font-weight: 800; padding: 8px 14px; border-radius: 8px; box-shadow: 0 4px 16px var(--shadow-color); z-index: 5; animation: gh-ach-pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes gh-ach-pop { 0% { transform: translate(-50%, -50%) scale(0.7); opacity: 0; } 100% { transform: translate(-50%, -50%) scale(1); opacity: 1; } }
.gh-kitty { position: absolute; right: 12px; bottom: 0; width: 300px; height: auto; pointer-events: none; image-rendering: pixelated; opacity: .95; }
@media (max-width: 768px) { .gh-kitty { right: -6px; width: 260px; } }
@media (max-width: 480px) { .gh-kitty { right: -10px; width: 200px; } }
</style>
