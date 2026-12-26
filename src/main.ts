import './styles/main.css';
import { GameApp } from './ui/GameApp';

const canvas = document.getElementById('game-canvas');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Could not find #game-canvas element.');
}

const app = new GameApp(canvas);

window.addEventListener('beforeunload', () => {
  app.dispose();
});
