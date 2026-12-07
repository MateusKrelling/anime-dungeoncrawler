import { Game3DApp } from '@/game3d/Game3DApp';

const container = document.getElementById('game-container');
if (!container) {
  throw new Error('Elemento #game-container não encontrado no DOM.');
}

const app = new Game3DApp(container);
void app.start();
