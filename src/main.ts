import { createApp } from 'vue';
import App from './App.vue';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import './styles.css';

createApp(App).mount('#app');

function scheduleServiceWorkerRegistration(): void {
  const run = (): void => {
    void registerServiceWorker();
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    window.setTimeout(run, 0);
  }
}

if (document.readyState === 'complete') {
  scheduleServiceWorkerRegistration();
} else {
  window.addEventListener('load', scheduleServiceWorkerRegistration, { once: true });
}
