// Вид 3D-сцены: рендерер + постобработка. В режиме «Красиво» сцена проходит через EffectComposer:
// RenderPass → UnrealBloomPass (светодиоды и окна светятся) → OutputPass (тон и цвет).
// В режиме «Быстрее» — обычный рендер без свечения и теней, пиксели 1:1.
// Использование: const view = createView(canvas, { bloom: 0.6, shadows: true });
//   view.render(scene, camera); view.setSize(w, h); view.setBloom(0.8); view.renderer — сам WebGLRenderer.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { newRenderer } from './common.js';
import * as Quality from './quality.js';

const PIXEL_RATIO = { high: 1.75, fast: 1 };

export function createView(canvas, opts = {}) {
  const renderer = newRenderer(canvas);
  // нейтральный тон: белые стены остаются белыми, а не желтеют, как при ACES
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = opts.exposure != null ? opts.exposure : 1;
  const wantShadows = opts.shadows !== false;
  let strength = opts.bloom != null ? opts.bloom : 0.6;
  let composer = null;
  let renderPass = null;
  let bloomPass = null;
  let w = 1;
  let h = 1;

  const high = () => Quality.get() === 'high';

  function buildComposer() {
    composer = new EffectComposer(renderer);
    renderPass = new RenderPass(new THREE.Scene(), new THREE.Camera());
    // порог выше 1: светятся только по-настоящему яркие светодиоды и окна, а не освещённые белые стены
    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), strength, opts.radius != null ? opts.radius : 0.55, opts.threshold != null ? opts.threshold : 1.6);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  function apply() {
    const q = high() ? 'high' : 'fast';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[q]));
    renderer.shadowMap.enabled = wantShadows && q === 'high';
    if (q === 'high' && strength > 0 && !composer) buildComposer();
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    }
  }

  const view = {
    renderer,
    get quality() { return high() ? 'high' : 'fast'; },
    render(scene, camera) {
      if (composer && high() && strength > 0) {
        renderPass.scene = scene;
        renderPass.camera = camera;
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    },
    setSize(nw, nh) {
      w = Math.max(1, nw);
      h = Math.max(1, nh);
      renderer.setSize(w, h, false);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
    },
    setBloom(s) {
      strength = s;
      if (bloomPass) bloomPass.strength = s;
      if (s > 0 && !composer && high()) apply();
    },
    get bloom() { return strength; },
  };

  apply();
  document.addEventListener('qualitychange', () => {
    apply();
    if (opts.onChange) opts.onChange(view);
  });
  return view;
}
