import { createApp } from 'vue';
import App from './App.vue';
import { scheduleServiceWorkerRegistration } from '../pwa/scheduleRegistration';
import './styles/index.css';

createApp(App).mount('#app');
scheduleServiceWorkerRegistration();
