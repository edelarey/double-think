import { createApp } from 'vue';
import App from './App.vue';
import 'bootstrap/dist/css/bootstrap.min.css';
import './style.css';
import { Chart, registerables } from 'chart.js';
import { Chart as VueChart } from 'vue-chartjs';
import { createRouter, createWebHistory } from 'vue-router';
import VideoAnalyzer from './components/VideoAnalyzer.vue';
import VideoBrowser from './components/VideoBrowser.vue';
import VideoSnippetLibrary from './components/VideoSnippetLibrary.vue';
import AudioAnalyzer from './components/AudioAnalyzer.vue';
import RealTimeAnalyzer from './components/RealTimeAnalyzer.vue';
import SnippetLibrary from './components/SnippetLibrary.vue';
import OutputBrowser from './components/OutputBrowser.vue';
import AboutTab from './components/AboutTab.vue';

Chart.register(...registerables);

const routes = [
  { path: '/', redirect: '/about' },
  { path: '/about', component: AboutTab },
  { path: '/video', component: VideoAnalyzer },
  { path: '/videos', component: VideoBrowser },
  { path: '/video-snippets', component: VideoSnippetLibrary },
  { path: '/file', component: AudioAnalyzer },
  { path: '/realtime', component: RealTimeAnalyzer },
  { path: '/snippets', component: SnippetLibrary },
  { path: '/audio-outputs', component: OutputBrowser },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

const app = createApp(App);
app.component('VChart', VueChart);
app.use(router);
app.mount('#app');