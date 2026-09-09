<template>
  <div class="row justify-content-center">
    <div class="col-lg-10">
      <div class="card shadow-sm mb-4">
        <div class="card-body">
          <h2 class="card-title text-center text-primary mb-4">About Double Think</h2>

          <div class="alert alert-info">
            <h5 class="alert-heading">What is Reverse Speech?</h5>
            <p>
              Reverse Speech is David John Oates' claim that ordinary speech also carries a backward message from the unconscious. Double Think is an analysis workstation for that practice: you reverse audio, listen slowly, and document what you hear.
            </p>
            <p class="mb-0 small">
              Linguists treat the theory as unproven. People often hear primed phrases in reversed noise (pareidolia). The tools below follow Oates' own listening protocol so you can test findings instead of suggesting them first.
            </p>
          </div>

          <h3 class="border-bottom pb-2 mb-3">Core Features</h3>

          <div class="row g-4 mb-4">
            <div class="col-md-6">
              <div class="card h-100 border-primary">
                <div class="card-header bg-primary text-white">
                  <h5 class="mb-0">🎬 Video Analysis</h5>
                </div>
                <div class="card-body">
                  <p class="card-text">Upload video files to analyze both visual cues and reversed audio simultaneously.</p>
                  <ul class="list-group list-group-flush">
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Dual video playback (Original & Reversed)</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Adjustable Reversal Chunk Size (0.1s - 5.0s)</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Synchronized scrubbing</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Dual Waveforms (Forward & Reverse)</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Expert Export Package (4-part sequence)</li>
                  </ul>
                </div>
              </div>
            </div>

            <div class="col-md-6">
              <div class="card h-100 border-success">
                <div class="card-header bg-success text-white">
                  <h5 class="mb-0">🔊 Audio Analysis</h5>
                </div>
                <div class="card-body">
                  <p class="card-text">Focus purely on the audio content with advanced filtering and speed controls.</p>
                  <ul class="list-group list-group-flush">
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Process MP3/WAV files</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Variable playback speed (0.25x - 2.0x)</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Real-time audio reversal</li>
                    <li class="list-group-item"><i class="bi bi-check-circle text-success me-2"></i>Frequency analysis</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <h3 class="border-bottom pb-2 mb-3">How to Use</h3>
          
          <div class="accordion" id="helpAccordion">
            <div class="accordion-item">
              <h2 class="accordion-header" id="headingOne">
                <button
                  class="accordion-button"
                  :class="{ collapsed: activeAccordion !== 'collapseOne' }"
                  type="button"
                  @click="toggleAccordion('collapseOne')"
                  aria-expanded="true"
                  aria-controls="collapseOne"
                >
                  Getting Started with Video Analysis
                </button>
              </h2>
              <div
                id="collapseOne"
                class="accordion-collapse collapse"
                :class="{ show: activeAccordion === 'collapseOne' }"
                aria-labelledby="headingOne"
                data-bs-parent="#helpAccordion"
              >
                <div class="accordion-body">
                  <ol>
                    <li>Go to the <strong>Video Analysis</strong> tab and upload a file.</li>
                    <li>Choose <strong>Chunk reverse</strong> to keep lip-sync, or <strong>Full reverse</strong> for classic backmasking (the reverse player runs the soundtrack backwards).</li>
                    <li>Listen at <strong>0.85x</strong> or <strong>0.7x</strong> — those are the speeds reverse-speech analysts actually use.</li>
                    <li>Use <strong>10s listen protocol</strong>: play ten seconds forward, then the same ten seconds reversed, without deciding in advance what you should hear.</li>
                    <li>If a phrase still stands out after a few passes, drag the waveforms to mark it and click <strong>Forward then reverse</strong> to A/B it.</li>
                    <li>Save a snippet with the forward transcript, reverse transcript, category, and the seven checkpoints. Validity is derived from how many checkpoints pass.</li>
                    <li>Export an expert package if you want the clip at several reverse speeds.</li>
                  </ol>
                </div>
              </div>
            </div>
            <div class="accordion-item">
              <h2 class="accordion-header" id="headingTwo">
                <button
                  class="accordion-button"
                  :class="{ collapsed: activeAccordion !== 'collapseTwo' }"
                  type="button"
                  @click="toggleAccordion('collapseTwo')"
                  aria-expanded="false"
                  aria-controls="collapseTwo"
                >
                  Using the Snippet Library
                </button>
              </h2>
              <div
                id="collapseTwo"
                class="accordion-collapse collapse"
                :class="{ show: activeAccordion === 'collapseTwo' }"
                aria-labelledby="headingTwo"
                data-bs-parent="#helpAccordion"
              >
                <div class="accordion-body">
                  <p>Check the <strong>Video Snippets</strong> or <strong>Audio Snippets</strong> tabs to review your saved findings.</p>
                  <ul>
                    <li>Play back the specific segment without searching the whole file.</li>
                    <li>See metadata like the used Chunk Size.</li>
                    <li>Download the snippet as a standalone file.</li>
                    <li>Add notes and annotations to your findings.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-5 text-center text-muted">
            <p><small>Double Think v1.1.0 &copy; 2026</small></p>
          </div>

        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';

const activeAccordion = ref('collapseOne');

const toggleAccordion = (id) => {
  if (activeAccordion.value === id) {
    activeAccordion.value = null;
  } else {
    activeAccordion.value = id;
  }
};
</script>

<style scoped>
.card-header h5 {
  font-weight: 600;
}
.list-group-item {
  border: none;
  padding-left: 0;
}
.alert-heading {
  display: flex;
  align-items: center;
}
</style>
