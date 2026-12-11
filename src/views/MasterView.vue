<template>
        <headerr/>

        <main class="main">
            <home/>

            <about/>

            <skills/>

            <github/>

            <qualification/>

            <services/>

            <portfolio/>

            <project/>

            <testimonial/>

            <contact/>
        </main>

        <footerr/>
        
        <dither-music-player/>
        <ai-assistant/>
</template>


<script>
import { defineAsyncComponent } from 'vue'
import Headerr from './pages/HeaderrView.vue';
import Home from './pages/HomeView.vue';
import About from './pages/AboutView.vue';
import Skills from './pages/SkillsView.vue';
import Qualification from './pages/QualificationView.vue';
import Services from './pages/ServicesView.vue';
import Project from './pages/ProjectView.vue';
import Testimonial from './pages/TestimonialView.vue';
import Contact from './pages/ContactView.vue';
import Footerr from './pages/FooterView.vue';
const Github = defineAsyncComponent(() => import('./pages/GithubView.vue'))
const Portfolio = defineAsyncComponent(() => import('./pages/PortfolioView.vue'))
const AiAssistant = defineAsyncComponent(() => import('../components/AiAssistant.vue'))
const DitherMusicPlayer = defineAsyncComponent(() => import('../components/DitherMusicPlayer.vue'))

export default {
    components: {Headerr, Home, About, Skills, Github, Qualification, Services, Portfolio, Project, Testimonial, Contact, Footerr, AiAssistant, DitherMusicPlayer},
    name: 'Master',
};
</script>