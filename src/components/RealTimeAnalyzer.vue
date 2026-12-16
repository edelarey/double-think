<template>
  <div class="card">
    <div class="card-body">
      <h3 class="card-title">Real-Time Analysis</h3>
      <button class="btn" :class="isRecording ? 'btn-danger' : 'btn-success'" @click="toggleRecording">
        {{ isRecording ? 'Stop Recording' : 'Start Recording' }}
      </button>
      <div v-if="error" class="alert alert-danger mt-3">{{ error }}</div>
      <!-- v-show (not v-if) so the canvas/container refs exist before recording starts -->
      <div v-show="isRecording" class="mt-3">
        <div class="row">
          <div class="col-md-6 mb-3">
            <h5>Real-Time Waveform</h5>
            <div ref="waveform" class="border">
              <canvas ref="waveformCanvas" class="w-100" height="100"></canvas>
            </div>
          </div>
          <div class="col-md-6 mb-3">
            <h5>Real-Time MFCC Spectrogram</h5>
            <div ref="mfccSpectrogram" class="border"></div>
          </div>
        </div>
        <template v-if="features">
          <h5>Real-Time MFCC Features</h5>
          <VChart type="bar" :data="realTimeChartData" :options="chartOptions" class="chart" />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import Meyda from 'meyda';
import p5 from 'p5';

const isRecording = ref(false);
const features = ref(null);
const error = ref(null);
const waveform = ref(null);
const waveformCanvas = ref(null);
const mfccSpectrogram = ref(null);
let audioContext = null;
let analyser = null;
let meydaAnalyzer = null;
let stream = null;
let p5Instance = null;
let animationId = null;
const mfccHistory = [];
const MFCC_HISTORY = 100;

function createSpectrogram() {
  if (p5Instance || !mfccSpectrogram.value) return;
  p5Instance = new p5((sketch) => {
    sketch.setup = () => {
      const width = mfccSpectrogram.value?.getBoundingClientRect().width || 400;
      sketch.createCanvas(width, 200).parent(mfccSpectrogram.value);
      sketch.noLoop();
      sketch.background(255);
    };
    sketch.draw = () => {
      sketch.background(255);
      if (!mfccHistory.length) return;
      const cols = mfccHistory.length;
      const rows = mfccHistory[0].length;
      const colW = sketch.width / MFCC_HISTORY;
      const rowH = sketch.height / rows;
      // Right-align so the newest frame is at the right edge.
      const offset = MFCC_HISTORY - cols;
      for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
          const v = mfccHistory[x][y];
          const shade = Math.max(0, Math.min(255, 255 - Math.abs(v) * 6));
          sketch.fill(shade, shade, 255 - shade / 4);
          sketch.noStroke();
          sketch.rect((x + offset) * colW, sketch.height - (y + 1) * rowH, colW + 0.5, rowH + 0.5);
        }
      }
    };
  });
}

function drawWaveform() {
  const canvas = waveformCanvas.value;
  if (!canvas || !analyser) return;
  const width = waveform.value?.getBoundingClientRect().width || 400;
  if (canvas.width !== Math.floor(width)) canvas.width = Math.floor(width);
  const ctx = canvas.getContext('2d');
  const data = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#4CAF50';
  ctx.beginPath();
  const step = canvas.width / data.length;
  for (let i = 0; i < data.length; i++) {
    const y = (0.5 - data[i] / 2) * canvas.height;
    if (i === 0) ctx.moveTo(0, y);
    else ctx.lineTo(i * step, y);
  }
  ctx.stroke();
  animationId = requestAnimationFrame(drawWaveform);
}

function stopRecording() {
  if (animationId) cancelAnimationFrame(animationId);
  animationId = null;
  if (meydaAnalyzer) {
    try { meydaAnalyzer.stop(); } catch { /* ignore */ }
  }
  meydaAnalyzer = null;
  analyser = null;
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  if (audioContext && audioContext.state !== 'closed') audioContext.close();
  audioContext = null;
  isRecording.value = false;
}

const toggleRecording = async () => {
  if (isRecording.value) {
    stopRecording();
    features.value = null;
    mfccHistory.length = 0;
    return;
  }

  error.value = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    isRecording.value = true;
    // Let the panels render before touching the canvas and p5 container.
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    createSpectrogram();

    audioContext = new AudioContext();
    if (audioContext.state === 'suspended') await audioContext.resume();
    const source = audioContext.createMediaStreamSource(stream);

    analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    drawWaveform();

    meydaAnalyzer = Meyda.createMeydaAnalyzer({
      audioContext,
      source,
      bufferSize: 512,
      featureExtractors: ['mfcc'],
      callback: (extractedFeatures) => {
        if (!extractedFeatures?.mfcc) return;
        features.value = Array.from(extractedFeatures.mfcc);
        mfccHistory.push(features.value);
        if (mfccHistory.length > MFCC_HISTORY) mfccHistory.shift();
        if (p5Instance) p5Instance.redraw();
      },
    });

    meydaAnalyzer.start();
  } catch (err) {
    stopRecording();
    error.value = 'Failed to access microphone: ' + err.message;
  }
};

onUnmounted(() => {
  stopRecording();
  if (p5Instance) {
    p5Instance.remove();
    p5Instance = null;
  }
});

const realTimeChartData = computed(() => {
  if (!features.value) return {};
  return {
    labels: Array.from({ length: features.value.length }, (_, i) => 'MFCC ' + (i + 1)),
    datasets: [
      {
        label: 'Real-Time MFCC',
        data: features.value,
        backgroundColor: 'rgba(54, 162, 235, 0.5)',
        borderColor: 'rgba(54, 162, 235, 1)',
        borderWidth: 1,
      },
    ],
  };
});

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    y: { title: { display: true, text: 'MFCC Value' } },
    x: { title: { display: true, text: 'Coefficient' } },
  },
};
</script>

<style scoped>
.chart {
  max-height: 300px;
}
.border {
  min-height: 100px;
}
</style>
