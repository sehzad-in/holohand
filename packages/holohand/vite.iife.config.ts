import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/global.ts', name: 'HoloHand', formats: ['iife', 'umd'], fileName: (f) => (f === 'iife' ? 'holohand.js' : 'holohand.umd.cjs') },
    target: 'es2020',
    minify: 'terser',
    terserOptions: { ecma: 2020, compress: { passes: 3, unsafe_arrows: true, unsafe_methods: true, pure_getters: true }, format: { comments: false }, mangle: { properties: { regex: /^(?:present|lastSeen|palmEma|cand|candN|pinchDown|needRelease|startT|lockUntil|hist|pin|lastSwipe|cooldownUntil|prevPalm|twoN|primaryLabel|lastT|applySmoothing|twoGeom|endTwo|endInteractions|listeners|lastVT|lastDetect|slowSince|startedAt|hoverEl|inertia|coachStage|prevScale|stopCamera|autoPerf|toastTimer|enableCamera|fallback|dCutoff|showPreview|drawSkeleton|setCursor|ripple|explain|toast|setBadge|synth|overlay|tracker|stream|process|handle|snapshot|perf|flickArmed|prevClose|trySwipe|lastSwipe|zoomTravel|applyPerf)$/ } } },
    sourcemap: true,
    emptyOutDir: false,
    rollupOptions: { output: { exports: 'default' } },
  },
});
