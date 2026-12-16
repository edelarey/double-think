<template>
  <div class="container my-4">
    <h1 class="text-center mb-4">Double Think - Reverse Speech Analysis</h1>
    <ul class="nav nav-tabs">
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'about' }" @click="activeTab = 'about'; $router.push('/about')">
          ℹ️ About
        </button>
      </li>
      <!-- Video Analysis (Primary) -->
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'video' }" @click="activeTab = 'video'; $router.push('/video')">
          🎬 Video Analysis
        </button>
      </li>
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'videos' }" @click="activeTab = 'videos'; $router.push('/videos')">
          📁 Video Browser
        </button>
      </li>
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'video-snippets' }" @click="activeTab = 'video-snippets'; $router.push('/video-snippets')">
          🎵 Video Snippets
        </button>
      </li>
      <!-- Audio Analysis (Legacy) -->
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'file' }" @click="activeTab = 'file'; $router.push('/file')">
          🔊 Audio Analysis
        </button>
      </li>
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'realtime' }" @click="activeTab = 'realtime'; $router.push('/realtime')">
          🎤 Real-Time
        </button>
      </li>
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'snippets' }" @click="activeTab = 'snippets'; $router.push('/snippets')">
          📋 Audio Snippets
        </button>
      </li>
      <li class="nav-item">
        <button class="nav-link" :class="{ active: activeTab === 'outputs' }" @click="activeTab = 'outputs'; $router.push('/audio-outputs')">
          📂 Audio Outputs
        </button>
      </li>
    </ul>
    <div class="tab-content mt-3">
      <router-view></router-view>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();

const activeTab = computed(() => {
  const path = route.path;
  if (path.startsWith('/video-snippets')) return 'video-snippets';
  if (path.startsWith('/videos')) return 'videos';
  if (path.startsWith('/video')) return 'video';
  if (path.startsWith('/realtime')) return 'realtime';
  if (path.startsWith('/snippets')) return 'snippets';
  if (path.startsWith('/audio-outputs')) return 'outputs';
  if (path.startsWith('/file')) return 'file';
  return 'about';
});
</script>

<style>
.nav-tabs .nav-link {
  font-size: 0.9rem;
}

.nav-tabs .nav-link.active {
  font-weight: 600;
}
</style>