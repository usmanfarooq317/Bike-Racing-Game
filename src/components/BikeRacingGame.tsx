'use client'
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/button';
import { Play, Pause, RotateCcw, Bike } from 'lucide-react';

// Make these initial values that will be scaled
const INITIAL_CANVAS_WIDTH = 400;
const INITIAL_CANVAS_HEIGHT = 640;

interface Entity {
  x: number;
  y: number;
  width: number;
  height: number;
  img?: HTMLImageElement;
  type?: 'traffic' | 'boost' | 'oil';
  vx?: number;
  vy?: number;
  color?: string;
}

const PLAYER_WIDTH = 48;
const PLAYER_HEIGHT = 78;

const BikeRacingGame: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [gameState, setGameState] = useState<'waiting' | 'playing' | 'paused' | 'gameOver'>('waiting');
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [scale, setScale] = useState(1);
  const [canvasDimensions, setCanvasDimensions] = useState({
    width: INITIAL_CANVAS_WIDTH,
    height: INITIAL_CANVAS_HEIGHT
  });

  const playerRef = useRef({
    x: INITIAL_CANVAS_WIDTH / 2 - PLAYER_WIDTH / 2,
    y: INITIAL_CANVAS_HEIGHT - PLAYER_HEIGHT - 28,
    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,
    angle: 0,
    vx: 0,
  });

  const keysRef = useRef<{ [k: string]: boolean }>({});
  const entitiesRef = useRef<Entity[]>([]);
  const frameRef = useRef(0);
  const scoreRef = useRef(0);
  const spawnCooldownRef = useRef(0);
  const speedRef = useRef(3);
  const boostActiveRef = useRef(false);
  const particlesRef = useRef<any[]>([]);
  const gameStateRef = useRef(gameState);

  // Handle responsiveness
  useEffect(() => {
    const handleResize = () => {
      if (!containerRef.current) return;
      
      const containerWidth = containerRef.current.clientWidth;
      const maxWidth = Math.min(containerWidth, INITIAL_CANVAS_WIDTH);
      const height = maxWidth * (INITIAL_CANVAS_HEIGHT / INITIAL_CANVAS_WIDTH);
      
      setScale(maxWidth / INITIAL_CANVAS_WIDTH);
      setCanvasDimensions({
        width: maxWidth,
        height: height
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // --- Player Bike Image (from Lucide `Bike`) ---
  const bikeImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    // Custom Top-View Racing Bike SVG
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="64" height="120" viewBox="0 0 64 120">
        <defs>
          <linearGradient id="bikeBody" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stop-color="#e11d48"/>
            <stop offset="100%" stop-color="#7f1d1d"/>
          </linearGradient>
          <linearGradient id="glass" x1="0" x2="1">
            <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.9"/>
            <stop offset="100%" stop-color="#1e40af" stop-opacity="0.9"/>
          </linearGradient>
        </defs>
        
        <!-- Rear wheel -->
        <circle cx="32" cy="110" r="12" fill="#111"/>
        <circle cx="32" cy="110" r="8" fill="#444"/>
        
        <!-- Front wheel -->
        <circle cx="32" cy="10" r="12" fill="#111"/>
        <circle cx="32" cy="10" r="8" fill="#444"/>
        
        <!-- Bike body -->
        <rect x="22" y="20" width="20" height="70" rx="10" fill="url(#bikeBody)" stroke="#111" stroke-width="2"/>
        
        <!-- Seat -->
        <rect x="24" y="80" width="16" height="15" rx="6" fill="#111"/>
        
        <!-- Fuel tank / main fairing -->
        <ellipse cx="32" cy="50" rx="14" ry="18" fill="url(#bikeBody)" stroke="#111" stroke-width="2"/>
        
        <!-- Windshield -->
        <ellipse cx="32" cy="28" rx="10" ry="12" fill="url(#glass)" stroke="#111" stroke-width="1.5"/>
        
        <!-- Headlight -->
        <circle cx="32" cy="16" r="6" fill="#facc15" stroke="#111" stroke-width="1.5"/>
      </svg>
    `;
    const img = new Image();
    img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    bikeImgRef.current = img;
  }, []);

  // --- Helper: Entity Images ---
  const generateEntityImage = (type: Entity['type'], color = '#ff6b6b') => {
    const w = 48;
    const h = 44;
    const img = new Image();
    if (type === 'boost') {
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>
        <rect width='${w}' height='${h}' rx='8' fill='yellow' stroke='#b38600' stroke-width='2'/>
        <path d='M12 22 L34 12 L30 34 Z' fill='#d94600'/>
      </svg>`;
      img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    } else if (type === 'oil') {
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>
        <ellipse cx='${w / 2}' cy='${h / 2}' rx='${w * 0.42}' ry='${h * 0.24}' fill='#0b0b0b' opacity='0.95'/>
      </svg>`;
      img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    } else {
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>
        <rect width='${w}' height='${h}' rx='10' fill='${color}' stroke='#222' stroke-width='2'/>
        <circle cx='12' cy='${h - 8}' r='6' fill='#111'/>
        <circle cx='${w - 12}' cy='${h - 8}' r='6' fill='#111'/>
      </svg>`;
      img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }
    return img;
  };

  // --- Safe localStorage load ---
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bikeRacing-highScore');
      if (saved) setHighScore(parseInt(saved));
    }
  }, []);

  // --- Draw loop ---
  const draw = useCallback((lineOffset: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas with proper scaling
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Apply scaling to maintain game proportions
    ctx.save();
    
    // Scale for high-DPI displays
    const dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);
    
    // Draw beautiful gradient background
    const gradient = ctx.createLinearGradient(0, 0, 0, canvasDimensions.height);
    gradient.addColorStop(0, 'hsl(220, 13%, 8%)');
    gradient.addColorStop(1, 'hsl(220, 13%, 12%)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvasDimensions.width, canvasDimensions.height);
    
    // Add star-like effects
    ctx.fillStyle = 'hsl(193, 76%, 56%)';
    for (let i = 0; i < 50; i++) {
      const x = (i * 37) % canvasDimensions.width;
      const y = (i * 41) % canvasDimensions.height;
      ctx.fillRect(x, y, 1, 1);
    }
    
    // Scale the game content
    ctx.scale(scale, scale);

    // road
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(60, 0, INITIAL_CANVAS_WIDTH - 120, INITIAL_CANVAS_HEIGHT);

    // dashed line
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 6;
    ctx.setLineDash([24, 22]);
    ctx.lineDashOffset = -lineOffset;
    ctx.beginPath();
    ctx.moveTo(INITIAL_CANVAS_WIDTH / 2, 0);
    ctx.lineTo(INITIAL_CANVAS_WIDTH / 2, INITIAL_CANVAS_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);

    // entities
    for (const e of entitiesRef.current) {
      if (e.img) ctx.drawImage(e.img, e.x, e.y, e.width, e.height);
    }

    // player bike (Lucide)
    const p = playerRef.current;
    if (bikeImgRef.current) {
      ctx.save();
      const cx = p.x + p.width / 2;
      const cy = p.y + p.height / 2;
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      ctx.drawImage(bikeImgRef.current, -p.width / 2, -p.height / 2, p.width, p.height);
      ctx.restore();
    }

    // score
    ctx.fillStyle = '#7ee3e0';
    ctx.font = '20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${scoreRef.current}`, INITIAL_CANVAS_WIDTH / 2, 36);

    if (gameStateRef.current === 'gameOver') {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, INITIAL_CANVAS_WIDTH, INITIAL_CANVAS_HEIGHT);
      ctx.fillStyle = '#ff6b6b';
      ctx.font = '34px monospace';
      ctx.fillText('CRASH!', INITIAL_CANVAS_WIDTH / 2, INITIAL_CANVAS_HEIGHT / 2);
    }
    
    ctx.restore();
  }, [scale, canvasDimensions]);

  // --- Update (unchanged game logic) ---
  const update = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;

    const p = playerRef.current;
    const left = keysRef.current['ArrowLeft'] || keysRef.current['a'];
    const right = keysRef.current['ArrowRight'] || keysRef.current['d'];
    const accelerating = keysRef.current['ArrowUp'] || keysRef.current['w'] || keysRef.current[' '];

    const targetVx = left ? -6 : right ? 6 : 0;
    p.vx += (targetVx - p.vx) * 0.18;
    p.x += p.vx;
    p.x = Math.max(68, Math.min(INITIAL_CANVAS_WIDTH - 68 - p.width, p.x));
    p.angle = (p.vx / 6) * 0.55;

    const base = 3;
    const diff = Math.floor(scoreRef.current / 30);
    let roadSpeed = base + diff + (accelerating ? 2 : 0);
    if (boostActiveRef.current) roadSpeed += 4;
    speedRef.current = roadSpeed;

    for (const e of entitiesRef.current) {
      e.y += speedRef.current + (e.vy || 0);
    }
    entitiesRef.current = entitiesRef.current.filter((e) => e.y < INITIAL_CANVAS_HEIGHT + 120);

    if (spawnCooldownRef.current <= 0 && entitiesRef.current.length < 4) {
      if (Math.random() < 0.045) {
        const lanes = 3;
        const laneW = (INITIAL_CANVAS_WIDTH - 136) / lanes;
        const lane = Math.floor(Math.random() * lanes);
        const x = 68 + lane * laneW + laneW / 2 - 24;
        const r = Math.random();
        if (r < 0.7) {
          const color = ['#ff6b6b', '#ff9f43', '#8b5cf6'][Math.floor(Math.random() * 3)];
          entitiesRef.current.push({
            x, y: -80, width: 48, height: 44, type: 'traffic',
            img: generateEntityImage('traffic', color)
          });
        } else if (r < 0.88) {
          entitiesRef.current.push({
            x, y: -80, width: 36, height: 36, type: 'boost',
            img: generateEntityImage('boost')
          });
        } else {
          entitiesRef.current.push({
            x, y: -80, width: 64, height: 24, type: 'oil',
            img: generateEntityImage('oil')
          });
        }
        spawnCooldownRef.current = 34 - Math.min(20, diff);
      }
    } else {
      spawnCooldownRef.current--;
    }

    for (let i = entitiesRef.current.length - 1; i >= 0; i--) {
      const e = entitiesRef.current[i];
      if (
        p.x < e.x + e.width &&
        p.x + p.width > e.x &&
        p.y < e.y + e.height &&
        p.y + p.height > e.y
      ) {
        if (e.type === 'boost') {
          boostActiveRef.current = true;
          setTimeout(() => (boostActiveRef.current = false), 2100);
          scoreRef.current += 4;
          setScore(scoreRef.current);
          entitiesRef.current.splice(i, 1);
        } else if (e.type === 'oil') {
          p.x += (Math.random() > 0.5 ? -1 : 1) * 34;
          scoreRef.current = Math.max(0, scoreRef.current - 2);
          setScore(scoreRef.current);
          entitiesRef.current.splice(i, 1);
        } else {
          setGameState('gameOver');
          gameStateRef.current = 'gameOver';
          if (scoreRef.current > highScore && typeof window !== 'undefined') {
            localStorage.setItem('bikeRacing-highScore', String(scoreRef.current));
            setHighScore(scoreRef.current);
          }
          return;
        }
      }
    }

    frameRef.current++;
    if (frameRef.current % 12 === 0) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
    }
  }, [highScore]);

  // --- Loop ---
  const lineOffsetRef = useRef(0);
  const loop = useCallback(() => {
    update();
    lineOffsetRef.current += speedRef.current;
    draw(lineOffsetRef.current);
    rafRef.current = requestAnimationFrame(loop);
  }, [update, draw]);

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => {
    draw(0);
    if (gameState === 'playing') {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(loop);
    } else {
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    }
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [gameState, loop, draw]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => (keysRef.current[e.key] = true);
    const up = (e: KeyboardEvent) => (keysRef.current[e.key] = false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  useEffect(() => { draw(0); }, [draw]);

  const startGame = () => {
    entitiesRef.current = [];
    playerRef.current.x = INITIAL_CANVAS_WIDTH / 2 - PLAYER_WIDTH / 2;
    playerRef.current.y = INITIAL_CANVAS_HEIGHT - PLAYER_HEIGHT - 28;
    playerRef.current.vx = 0;
    scoreRef.current = 0;
    frameRef.current = 0;
    spawnCooldownRef.current = 0;
    boostActiveRef.current = false;
    setScore(0);
    setGameState('playing');
    gameStateRef.current = 'playing';
  };

  const togglePause = () => {
    if (gameState === 'playing') {
      setGameState('paused');
      gameStateRef.current = 'paused';
    } else if (gameState === 'paused') {
      setGameState('playing');
      gameStateRef.current = 'playing';
    }
  };

  const resetGame = () => {
    setGameState('waiting');
    gameStateRef.current = 'waiting';
    entitiesRef.current = [];
    scoreRef.current = 0;
    setScore(0);
    draw(0);
  };

  const touchDown = (k: string) => { keysRef.current[k] = true; };
  const touchUp = (k: string) => { keysRef.current[k] = false; };

  // Prevent default touch behavior to avoid scrolling while playing
  useEffect(() => {
    const preventDefault = (e: TouchEvent) => {
      if (gameStateRef.current === 'playing') {
        e.preventDefault();
      }
    };
    
    document.addEventListener('touchmove', preventDefault, { passive: false });
    
    return () => {
      document.removeEventListener('touchmove', preventDefault);
    };
  }, []);

  return (
    <div className="flex flex-col items-center p-4 bg-gaming-dark rounded-lg w-full max-w-md mx-auto">
      <div className="flex justify-between w-full text-center gap-4">
        <div>
          <div className="text-xs sm:text-sm text-muted-foreground">Score</div>
          <div className="text-lg sm:text-2xl font-bold text-gaming-cyan">{score}</div>
        </div>
        <div>
          <div className="text-xs sm:text-sm text-muted-foreground">High Score</div>
          <div className="text-lg sm:text-2xl font-bold text-gaming-purple">{highScore}</div>
        </div>
      </div>

      <div 
        ref={containerRef}
        className="relative border-2 border-border rounded-lg overflow-hidden neon-glow w-full"
        style={{ maxWidth: '400px' }}
      >
        <canvas 
          ref={canvasRef} 
          width={canvasDimensions.width * (window.devicePixelRatio || 1)} 
          height={canvasDimensions.height * (window.devicePixelRatio || 1)} 
          className="block cursor-pointer w-full"
          style={{ 
            width: `${canvasDimensions.width}px`,
            height: `${canvasDimensions.height}px`
          }}
        />
        {/* Mobile Controls */}
        <div className="absolute bottom-2 left-2 right-2 flex justify-between pointer-events-none">
          <div className="flex gap-2 pointer-events-auto">
            <button
              onTouchStart={() => touchDown('ArrowLeft')}
              onTouchEnd={() => touchUp('ArrowLeft')}
              onMouseDown={() => touchDown('ArrowLeft')}
              onMouseUp={() => touchUp('ArrowLeft')}
              className="bg-white/20 px-4 py-3 rounded-md text-white text-xl touch-manipulation"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >◀</button>
            <button
              onTouchStart={() => touchDown('ArrowRight')}
              onTouchEnd={() => touchUp('ArrowRight')}
              onMouseDown={() => touchDown('ArrowRight')}
              onMouseUp={() => touchUp('ArrowRight')}
              className="bg-white/20 px-4 py-3 rounded-md text-white text-xl touch-manipulation"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >▶</button>
          </div>
          <div className="pointer-events-auto">
            <button
              onTouchStart={() => touchDown('ArrowUp')}
              onTouchEnd={() => touchUp('ArrowUp')}
              onMouseDown={() => touchDown('ArrowUp')}
              onMouseUp={() => touchUp('ArrowUp')}
              className="bg-white/20 px-5 py-3 rounded-md text-white text-xl touch-manipulation"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >▲</button>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-4 w-full justify-center">
        {gameState === 'waiting' && (
          <Button onClick={startGame} className="bg-primary hover:bg-primary/80 neon-glow text-xs sm:text-sm py-2 sm:py-2 px-3 sm:px-4">
            <Play className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
            Start Game
          </Button>
        )}
        {(gameState === 'playing' || gameState === 'paused') && (
          <>
            <Button onClick={togglePause} variant="outline" className="border-primary text-primary text-xs sm:text-sm py-2 sm:py-2 px-3 sm:px-4">
              {gameState === 'playing' ? <Pause className="h-3 w-3 sm:h-4 sm:w-4 mr-2" /> : <Play className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />}
              {gameState === 'playing' ? 'Pause' : 'Resume'}
            </Button>
            <Button onClick={resetGame} variant="outline" className="border-destructive text-destructive text-xs sm:text-sm py-2 sm:py-2 px-3 sm:px-4">
              <RotateCcw className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
              Reset
            </Button>
          </>
        )}
        {gameState === 'gameOver' && (
          <>
            <Button onClick={startGame} className="bg-primary hover:bg-primary/80 neon-glow text-xs sm:text-sm py-2 sm:py-2 px-3 sm:px-4">
              <Play className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
              Play Again
            </Button>
            <Button onClick={resetGame} variant="outline" className="border-secondary text-secondary-foreground text-xs sm:text-sm py-2 sm:py-2 px-3 sm:px-4">
              <RotateCcw className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
              Reset
            </Button>
          </>
        )}
      </div>

      <div className="text-center text-xs sm:text-sm text-muted-foreground w-full">
        <p>Use Arrow Keys / WASD to steer. Up/W accelerates. On mobile use buttons.</p>
        <p>Avoid traffic, collect boosts, and don't slip on oil!</p>
      </div>
    </div>
  );
};

export default BikeRacingGame;