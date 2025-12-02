import React, { useRef, useEffect } from 'react';
import { GameState, Soldier, Team, SoldierState, Position, VehicleType, VehicleState, AbilityType, ProjectileType, SquadType, GameMap, SpawnZone } from '../types';
import { CELL_SIZE, SOLDIER_RADIUS, UAV_RADIUS, CUAV_RADIUS, FIELD_OF_VIEW, HELI_VIEW_RADIUS, JEEP_VISION_RANGE, JEEP_FOV, SNIPER_RANGE, SNIPER_FOV, ATTACK_HELI_RANGE, DRONE_VIEW_RANGE, TANK_VISION_RANGE } from '../constants';

interface GameCanvasProps {
  gameState: GameState;
  selectedSquadId: string | null;
  onSelectSoldier: (squadId: string) => void;
  onMapRightClick: (pos: Position) => void;
  viewport: { x: number, y: number, scale: number };
  setViewport: React.Dispatch<React.SetStateAction<{ x: number, y: number, scale: number }>>;
  showFogOverlay?: boolean;
  activeAbility: AbilityType;
  onAbilityExecute: (pos: Position) => void;
  onAbilityCancel: () => void;
}

const lerpAngle = (start: number, end: number, t: number) => {
    let diff = end - start;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return start + diff * t;
};

// Helper to render static map elements to an offscreen canvas
const renderStaticMap = (ctx: CanvasRenderingContext2D, map: GameMap, spawnZones: SpawnZone[]) => {
    const width = map.width * CELL_SIZE;
    const height = map.height * CELL_SIZE;
    
    // Clear and set background
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, width, height);

    // Draw Grid
    ctx.lineWidth = 1; ctx.strokeStyle = '#1a1a1a'; ctx.beginPath();
    for (let x = 0; x <= map.width; x++) { ctx.moveTo(x * CELL_SIZE, 0); ctx.lineTo(x * CELL_SIZE, height); }
    for (let y = 0; y <= map.height; y++) { ctx.moveTo(0, y * CELL_SIZE); ctx.lineTo(width, y * CELL_SIZE); }
    ctx.stroke();

    // Draw Zones
    spawnZones.forEach(zone => {
           ctx.save(); ctx.strokeStyle = zone.team === Team.BLUE ? '#3b82f6' : '#f97316';
           ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.strokeRect(zone.x * CELL_SIZE, zone.y * CELL_SIZE, zone.w * CELL_SIZE, zone.h * CELL_SIZE);
           ctx.fillStyle = zone.team === Team.BLUE ? 'rgba(59, 130, 246, 0.05)' : 'rgba(249, 115, 22, 0.05)';
           ctx.fillRect(zone.x * CELL_SIZE, zone.y * CELL_SIZE, zone.w * CELL_SIZE, zone.h * CELL_SIZE); ctx.restore();
    });

    // Draw Map Cells
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const cell = map.grid[y][x];
          const px = x * CELL_SIZE, py = y * CELL_SIZE;
          
          if (cell.isVoid) {
             ctx.fillStyle = '#050505'; 
             ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
             continue; 
          }
          
          if (cell.isRoad) {
             ctx.fillStyle = '#1c1917'; 
             ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
             if ((x + y) % 3 === 0) {
                 ctx.fillStyle = 'rgba(255,255,255,0.02)';
                 ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
             }
          }

          if (cell.isCrater) { ctx.fillStyle = '#080808'; ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE); }
          
          if (cell.isWall && !cell.isWindow) { 
              ctx.fillStyle = '#111111'; ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE); 
              ctx.strokeStyle = '#444444'; ctx.strokeRect(px, py, CELL_SIZE, CELL_SIZE); 
          } 
          else if (cell.isWindow) {
            if (!cell.isBroken) {
                ctx.strokeStyle = '#00aaaa'; ctx.lineWidth = 2; ctx.beginPath();
                if (map.grid[y][x-1]?.isWall || map.grid[y][x+1]?.isWall) { ctx.moveTo(px, py + CELL_SIZE/2); ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE/2); } else { ctx.moveTo(px + CELL_SIZE/2, py); ctx.lineTo(px + CELL_SIZE/2, py + CELL_SIZE); }
                ctx.stroke();
            } else {
                ctx.fillStyle = '#00aaaa'; const seed = x * 7 + y * 13;
                for(let i=0; i<3; i++) { ctx.fillRect(px + ((seed * (i+1)) % 10) / 10 * CELL_SIZE, py + ((seed * (i+2)) % 10) / 10 * CELL_SIZE, 2, 2); }
            }
          }
          else if (cell.isCover && !cell.isVehicleWreck) { 
              ctx.fillStyle = '#1a1a1a'; ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4); 
              ctx.strokeStyle = '#555'; ctx.strokeRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4); 
          }
        }
    }
};

const GameCanvas: React.FC<GameCanvasProps> = ({ 
    gameState, 
    selectedSquadId, 
    onSelectSoldier, 
    onMapRightClick, 
    viewport, 
    setViewport,
    showFogOverlay = false,
    activeAbility,
    onAbilityExecute,
    onAbilityCancel
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  const staticCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas')); // Offscreen buffer for map
  const containerRef = useRef<HTMLDivElement>(null);
  const visualFacingsRef = useRef<Map<string, number>>(new Map());
  const gameStateRef = useRef(gameState);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{x: number, y: number} | null>(null);
  const lastMapUpdateRef = useRef<number>(0);
  const frameCountRef = useRef<number>(0);

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let animationFrameId: number;

    const draw = () => {
      frameCountRef.current++;
      const state = gameStateRef.current;
      if (!state) return; // Guard against null state
      const { map, soldiers, projectiles, squads, vehicles, explosions, spawnZones, flags, config, mines } = state;
      const mapWidth = map.width * CELL_SIZE;
      const mapHeight = map.height * CELL_SIZE;

      if (canvas.width !== container.clientWidth || canvas.height !== container.clientHeight) {
          canvas.width = container.clientWidth; canvas.height = container.clientHeight;
      }
      
      // Initialize or Resize Static Canvas
      const staticCanvas = staticCanvasRef.current;
      if (staticCanvas.width !== mapWidth || staticCanvas.height !== mapHeight) {
          staticCanvas.width = mapWidth;
          staticCanvas.height = mapHeight;
          lastMapUpdateRef.current = -1; // Force redraw
      }

      // Update Static Layer (throttled to ~15fps or 4 ticks to capture destruction without killing perf)
      if (lastMapUpdateRef.current === -1 || (state.time % 4 === 0 && state.time !== lastMapUpdateRef.current)) {
          const staticCtx = staticCanvas.getContext('2d');
          if (staticCtx) {
              renderStaticMap(staticCtx, map, spawnZones);
              lastMapUpdateRef.current = state.time;
          }
      }

      ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(viewport.x, viewport.y);
      ctx.scale(viewport.scale, viewport.scale);

      // Draw Static Layer
      ctx.drawImage(staticCanvas, 0, 0);

      // Mines (Dynamic on top of static map)
      mines.forEach(mine => {
          if (!mine.active) return;
          if (mine.team === Team.ORANGE && showFogOverlay && config.fogOfWar) {
               return; 
          }
          const px = mine.position.x * CELL_SIZE;
          const py = mine.position.y * CELL_SIZE;
          ctx.fillStyle = mine.team === Team.BLUE ? '#3b82f6' : '#f97316';
          ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI*2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
      });

      // Flags
      flags.forEach(flag => {
          if (!flag.carrierId && !flag.isHome && !flag.isDropped) return; 
          const px = flag.position.x * CELL_SIZE, py = flag.position.y * CELL_SIZE;
          ctx.save(); ctx.translate(px, py); ctx.fillStyle = flag.team === Team.BLUE ? '#3b82f6' : '#f97316';
          ctx.fillRect(-2, -15, 4, 30); ctx.beginPath(); ctx.moveTo(2, -15); ctx.lineTo(15, -8); ctx.lineTo(2, 0); ctx.fill();
          if (flag.isHome) { ctx.strokeStyle = flag.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI*2); ctx.stroke(); }
          ctx.restore();
      });

      // Soldiers
      soldiers.forEach((soldier) => {
        if (!soldier.isVisibleToPlayer && soldier.team === Team.ORANGE) return;
        if (soldier.state === SoldierState.DEAD) {
             ctx.save(); ctx.translate(soldier.position.x * CELL_SIZE, soldier.position.y * CELL_SIZE); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(0, 0, SOLDIER_RADIUS * CELL_SIZE, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return;
        }
        const px = soldier.position.x * CELL_SIZE, py = soldier.position.y * CELL_SIZE;
        let currentFacing = visualFacingsRef.current.get(soldier.id) ?? soldier.facing;
        const newFacing = lerpAngle(currentFacing, soldier.facing, 0.2); 
        visualFacingsRef.current.set(soldier.id, newFacing);

        ctx.save(); ctx.translate(px, py);
        
        // Squad Leader Star Icon
        const isLeader = soldier.id.endsWith('-0');
        if (isLeader) {
             ctx.save();
             ctx.fillStyle = '#fbbf24'; // Amber
             ctx.beginPath();
             const starSize = 3;
             ctx.translate(0, -12); // Above head
             for(let i=0; i<5; i++) {
                 ctx.lineTo(Math.cos((18+i*72)*Math.PI/180)*starSize, -Math.sin((18+i*72)*Math.PI/180)*starSize);
                 ctx.lineTo(Math.cos((54+i*72)*Math.PI/180)*(starSize/2), -Math.sin((54+i*72)*Math.PI/180)*(starSize/2));
             }
             ctx.closePath();
             ctx.fill();
             ctx.restore();
        }

        ctx.rotate(newFacing);
        const isSelectedSquad = soldier.squadId === selectedSquadId;
        if (isSelectedSquad) { ctx.shadowColor = '#22c55e'; ctx.shadowBlur = 10; }
        ctx.fillStyle = soldier.team === Team.BLUE ? '#3b82f6' : '#f97316';
        if (isSelectedSquad) ctx.fillStyle = '#22c55e';

        if (soldier.type === SquadType.SNIPER) {
            // Triangle
            ctx.beginPath(); ctx.moveTo(SOLDIER_RADIUS * CELL_SIZE, 0); ctx.lineTo(-SOLDIER_RADIUS * CELL_SIZE, -5); ctx.lineTo(-SOLDIER_RADIUS * CELL_SIZE, 5); ctx.fill();
            // Barrel
             ctx.fillStyle = '#000'; ctx.fillRect(0, -1, 15, 2);
        } else if (soldier.type === SquadType.MORTAR) {
            ctx.beginPath(); ctx.arc(0, 0, SOLDIER_RADIUS * CELL_SIZE, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI*2); ctx.fill();
        } else {
             ctx.beginPath(); ctx.moveTo(SOLDIER_RADIUS * CELL_SIZE, 0); ctx.lineTo(-SOLDIER_RADIUS * CELL_SIZE, -SOLDIER_RADIUS * CELL_SIZE * 0.8); ctx.lineTo(-SOLDIER_RADIUS * CELL_SIZE * 0.5, 0); ctx.lineTo(-SOLDIER_RADIUS * CELL_SIZE, SOLDIER_RADIUS * CELL_SIZE * 0.8); ctx.closePath(); ctx.fill();
        }

        if (soldier.hp < soldier.maxHp) { ctx.rotate(-newFacing); ctx.fillStyle = '#333'; ctx.fillRect(-10, -15, 20, 3); ctx.fillStyle = soldier.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.fillRect(-10, -15, 20 * (Math.max(0, soldier.hp) / soldier.maxHp), 3); }
        const flag = flags.find(f => f.carrierId === soldier.id);
        if (flag) { if (soldier.hp === soldier.maxHp) ctx.rotate(-newFacing); ctx.fillStyle = flag.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -20, 4, 0, Math.PI*2); ctx.fill(); ctx.stroke(); }
        ctx.restore();
      });

      // Vehicles
      vehicles.forEach(v => {
          const px = v.position.x * CELL_SIZE, py = v.position.y * CELL_SIZE;
          ctx.save(); ctx.translate(px, py); 
          
          if (v.type === VehicleType.TANK) {
              // Tank Body
              ctx.rotate(v.rotation);
              const isWrecked = v.state === VehicleState.WRECKED;
              const color = isWrecked ? '#444' : (v.team === Team.BLUE ? '#1e3a8a' : '#9a3412');
              
              // Tracks
              ctx.fillStyle = '#111'; 
              ctx.fillRect(-18, -14, 36, 6); // Left Track
              ctx.fillRect(-18, 8, 36, 6);   // Right Track
              
              // Hull
              ctx.fillStyle = color;
              ctx.fillRect(-16, -8, 32, 16);
              
              // Detail lines
              ctx.fillStyle = 'rgba(0,0,0,0.2)';
              ctx.fillRect(-10, -6, 4, 12);
              ctx.fillRect(0, -6, 4, 12);
              
              if (!isWrecked && v.hp < v.maxHp) {
                  ctx.rotate(-v.rotation);
                  ctx.fillStyle = '#333'; ctx.fillRect(-15, -25, 30, 3);
                  ctx.fillStyle = v.team === Team.BLUE ? '#3b82f6' : '#f97316';
                  ctx.fillRect(-15, -25, 30 * (v.hp / v.maxHp), 3);
                  ctx.rotate(v.rotation); // Rotate back for turret
              }

              // Turret (Independent Rotation)
              if (v.turretRotation !== undefined) {
                  ctx.rotate(-v.rotation); // Undo body rotation
                  ctx.rotate(v.turretRotation); // Apply turret rotation
                  
                  // Barrel
                  ctx.fillStyle = '#000';
                  ctx.fillRect(0, -3, 28, 6);
                  ctx.fillRect(26, -4, 4, 8); // Muzzle brake
                  
                  // Turret block
                  ctx.fillStyle = isWrecked ? '#333' : (v.team === Team.BLUE ? '#2563eb' : '#ea580c');
                  ctx.beginPath();
                  ctx.rect(-8, -10, 16, 20);
                  ctx.fill();
                  ctx.strokeStyle = '#000';
                  ctx.lineWidth = 1;
                  ctx.stroke();
                  
                  // Hatch
                  ctx.fillStyle = '#000';
                  ctx.beginPath(); ctx.arc(-2, 0, 3, 0, Math.PI*2); ctx.fill();
              }
          }
          else if (v.type === VehicleType.MISSILE) { 
              ctx.rotate(v.rotation);
              ctx.fillStyle = '#ccc'; ctx.fillRect(-10, -3, 20, 6); ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-20, -4); ctx.lineTo(-20, 4); ctx.fill(); 
          }
          else if (v.type === VehicleType.DRONE) {
              ctx.rotate(v.rotation);
              const color = v.team === Team.BLUE ? '#3b82f6' : '#f97316';
              ctx.strokeStyle = color; ctx.lineWidth = 2;
              ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, 6); ctx.moveTo(6, -6); ctx.lineTo(-6, 6); ctx.stroke();
              ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI*2); ctx.fill();
              ctx.fillStyle = 'rgba(255,255,255,0.4)';
              const t = performance.now() * 0.02;
              const bladeSize = 4;
              [{x:-6,y:-6}, {x:6,y:6}, {x:6,y:-6}, {x:-6,y:6}].forEach((pos, i) => {
                  ctx.save(); ctx.translate(pos.x, pos.y); ctx.rotate(t * (i % 2 === 0 ? 1 : -1));
                  ctx.fillRect(-bladeSize, -1, bladeSize*2, 2); ctx.fillRect(-1, -bladeSize, 2, bladeSize*2);
                  ctx.restore();
              });
          }
          else if (v.type === VehicleType.JEEP) {
              ctx.rotate(v.rotation);
              const isWrecked = v.state === VehicleState.WRECKED;
              const bodyColor = isWrecked ? '#333' : (v.team === Team.BLUE ? '#3b82f6' : '#f97316');
              ctx.fillStyle = isWrecked ? '#000' : '#111'; ctx.fillRect(-14, -12, 8, 4); ctx.fillRect(6, -12, 8, 4); ctx.fillRect(-14, 8, 8, 4); ctx.fillRect(6, 8, 8, 4);
              ctx.fillStyle = bodyColor; ctx.fillRect(-16, -8, 32, 16); ctx.fillStyle = isWrecked ? '#111' : '#87ceeb'; ctx.fillRect(2, -6, 4, 12); ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(8, -6, 6, 12);
              if (!isWrecked && v.hp < v.maxHp) { ctx.rotate(-v.rotation); ctx.fillStyle = '#333'; ctx.fillRect(-12, -20, 24, 3); ctx.fillStyle = bodyColor; ctx.fillRect(-12, -20, 24 * (v.hp / v.maxHp), 3); }
          }
          else if (v.type === VehicleType.HELICOPTER) {
              ctx.rotate(v.rotation);
              ctx.fillStyle = v.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.fillRect(-15, -8, 30, 16); ctx.fillRect(-35, -2, 20, 4);
              ctx.save(); ctx.rotate(performance.now() * 0.0075); ctx.fillStyle = '#cccccc'; ctx.fillRect(-45, -1, 90, 2); ctx.fillRect(-1, -45, 2, 90); ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0,0, 5, 0, Math.PI*2); ctx.fill(); ctx.restore();
          }
          else if (v.type === VehicleType.ATTACK_HELI) {
              ctx.rotate(v.rotation);
              const color = v.team === Team.BLUE ? '#3b82f6' : '#f97316';
              ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(-20, -8); ctx.lineTo(-20, 8); ctx.fill();
              ctx.fillStyle = color; ctx.fillRect(-10, -6, 20, 12);
              ctx.fillStyle = '#222'; ctx.fillRect(-5, -20, 12, 40); 
              ctx.fillStyle = '#333'; ctx.fillRect(0, -22, 6, 8); ctx.fillRect(0, 14, 6, 8);
              ctx.save(); 
              ctx.rotate(performance.now() * 0.0075); 
              ctx.fillStyle = '#cccccc'; ctx.fillRect(-50, -1, 100, 2); ctx.fillRect(-1, -50, 2, 100); 
              ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0,0, 4, 0, Math.PI*2); ctx.fill(); 
              ctx.restore();
              ctx.fillStyle = '#111'; ctx.fillRect(-35, -1, 15, 2);
              if (v.hp < v.maxHp) { ctx.rotate(-v.rotation); ctx.fillStyle = '#333'; ctx.fillRect(-15, -30, 30, 3); ctx.fillStyle = color; ctx.fillRect(-15, -30, 30 * (v.hp / v.maxHp), 3); }
          }
          else if (v.type === VehicleType.UAV) { ctx.rotate(v.rotation); ctx.strokeStyle = v.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, 5); ctx.lineTo(-5, -5); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, UAV_RADIUS * CELL_SIZE, 0, Math.PI*2); ctx.globalAlpha = 0.3; ctx.stroke(); ctx.globalAlpha = 1.0; }
          else if (v.type === VehicleType.CUAV) { ctx.rotate(v.rotation); ctx.fillStyle = v.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.beginPath(); ctx.rect(-8, -8, 16, 16); ctx.fill(); const r = CUAV_RADIUS * CELL_SIZE; ctx.strokeStyle = v.team === Team.BLUE ? '#3b82f6' : '#f97316'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.globalAlpha = 0.4; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1.0; }
          ctx.restore();
      });

      // Projectiles
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.beginPath();
      projectiles.forEach(p => {
          const px = p.x * CELL_SIZE, py = p.y * CELL_SIZE;
          if (p.type === ProjectileType.MORTAR_SHELL) {
               ctx.save(); ctx.translate(px, py);
               const scale = 1 + (p.arcHeight || 0);
               if ((p.arcHeight || 0) > 0.1) {
                   ctx.save();
                   ctx.scale(1 / scale, 1 / scale); 
                   ctx.fillStyle = 'rgba(0,0,0,0.3)';
                   ctx.beginPath(); ctx.arc(2, 2, 4, 0, Math.PI*2); ctx.fill();
                   ctx.restore();
               }
               ctx.scale(scale, scale);
               ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI*2); ctx.fill();
               ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(-1, -1, 1, 0, Math.PI*2); ctx.fill(); 
               ctx.restore();
          } else if (p.type === ProjectileType.ROCKET) {
               ctx.save(); ctx.translate(px, py);
               const angle = Math.atan2(p.vy, p.vx);
               ctx.rotate(angle);
               ctx.fillStyle = '#fff'; ctx.fillRect(-5, -1, 10, 2);
               ctx.fillStyle = '#f00'; ctx.beginPath(); ctx.arc(-6, 0, 3, 0, Math.PI*2); ctx.fill(); 
               ctx.restore();
          } else if (p.type === ProjectileType.TANK_SHELL) {
               // Render as a yellow tracer line
               const tailX = p.vx * 3.0 * CELL_SIZE; // Longer tail for speed effect
               const tailY = p.vy * 3.0 * CELL_SIZE;
               ctx.save();
               ctx.strokeStyle = '#fbbf24';
               ctx.lineWidth = 3;
               ctx.lineCap = 'round';
               ctx.beginPath();
               ctx.moveTo(px, py);
               ctx.lineTo(px - tailX, py - tailY);
               ctx.stroke();
               
               // Bright head
               ctx.fillStyle = '#fff';
               ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI*2); ctx.fill();
               ctx.restore();
          } else {
               const tailX = p.vx * 0.2 * CELL_SIZE, tailY = p.vy * 0.2 * CELL_SIZE;
               ctx.moveTo(px, py); ctx.lineTo(px - tailX, py - tailY);
          }
      });
      ctx.stroke();

      // Explosions
      explosions.forEach(exp => {
          const px = exp.position.x * CELL_SIZE, py = exp.position.y * CELL_SIZE, r = exp.radius * CELL_SIZE;
          ctx.save(); ctx.translate(px, py);
          if (exp.age < 5) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.fill(); }
          ctx.strokeStyle = '#aaaaaa'; ctx.lineWidth = 4 * (1 - exp.age/exp.maxAge); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.stroke(); ctx.restore();
      });

      // Fog Overlay
      if (config.fogOfWar && showFogOverlay) {
          const fogCanvas = fogCanvasRef.current;
          const FOG_SCALE = 0.5;
          const shouldUpdateFog = frameCountRef.current % 2 === 0;

          if (fogCanvas.width !== mapWidth * FOG_SCALE || fogCanvas.height !== mapHeight * FOG_SCALE) {
              fogCanvas.width = mapWidth * FOG_SCALE;
              fogCanvas.height = mapHeight * FOG_SCALE;
              const fCtx = fogCanvas.getContext('2d');
              if (fCtx) fCtx.scale(FOG_SCALE, FOG_SCALE);
          }

          if (shouldUpdateFog) {
              const fogCtx = fogCanvas.getContext('2d');
              if (fogCtx) {
                  fogCtx.save();
                  // Reset transform to identity for clear to work on whole canvas regardless of current scale
                  fogCtx.setTransform(1, 0, 0, 1, 0, 0);
                  fogCtx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
                  
                  // Restore FOG_SCALE
                  fogCtx.scale(FOG_SCALE, FOG_SCALE);
                  
                  fogCtx.fillStyle = 'rgba(0, 0, 0, 0.7)'; 
                  fogCtx.fillRect(0, 0, mapWidth, mapHeight);
                  fogCtx.globalCompositeOperation = 'destination-out'; 
                  fogCtx.fillStyle = '#ffffff'; 

                  soldiers.forEach(s => {
                      if (s.team === Team.BLUE && s.hp > 0) {
                          const px = s.position.x * CELL_SIZE, py = s.position.y * CELL_SIZE;
                          const facing = visualFacingsRef.current.get(s.id) ?? s.facing;
                          const r = (s.type === SquadType.SNIPER ? SNIPER_RANGE : config.visionRange) * CELL_SIZE;
                          const fov = s.type === SquadType.SNIPER ? SNIPER_FOV : FIELD_OF_VIEW;
                          fogCtx.beginPath(); fogCtx.moveTo(px, py); fogCtx.arc(px, py, r, facing - fov/2, facing + fov/2); fogCtx.lineTo(px, py); fogCtx.fill();
                      }
                  });
                  
                  // Vehicle Fog
                  vehicles.forEach(v => {
                       if (v.team === Team.BLUE && v.state !== VehicleState.WRECKED) {
                            const px = v.position.x * CELL_SIZE, py = v.position.y * CELL_SIZE;
                            let r = 0, fov = 0, angle = 0;
                            if (v.type === VehicleType.UAV && v.state === VehicleState.ACTION) { r = UAV_RADIUS * CELL_SIZE; fov = Math.PI * 2; angle = 0; }
                            else if (v.type === VehicleType.HELICOPTER) { r = HELI_VIEW_RADIUS * CELL_SIZE; fov = Math.PI * 2; angle = 0; }
                            else if (v.type === VehicleType.JEEP) { r = JEEP_VISION_RANGE * CELL_SIZE; fov = JEEP_FOV; angle = v.rotation; }
                            else if (v.type === VehicleType.ATTACK_HELI) { r = ATTACK_HELI_RANGE * CELL_SIZE; fov = Math.PI/2; angle = v.rotation; }
                            else if (v.type === VehicleType.DRONE) { r = DRONE_VIEW_RANGE * CELL_SIZE; fov = Math.PI * 2; angle = 0; }
                            else if (v.type === VehicleType.TANK) { r = TANK_VISION_RANGE * CELL_SIZE; fov = Math.PI * 2; angle = 0; }
    
                            if (r > 0) {
                                fogCtx.beginPath(); fogCtx.moveTo(px, py); fogCtx.arc(px, py, r, angle - fov/2, angle + fov/2); fogCtx.lineTo(px, py); fogCtx.fill();
                            }
                       }
                  });
    
                  fogCtx.restore();
              }
          }
          ctx.drawImage(fogCanvas, 0, 0, mapWidth, mapHeight);
      }

      // Orders Indicator
      if (selectedSquadId) {
          const squad = squads.find(s => s.id === selectedSquadId);
          if (squad && squad.orders) {
              const ox = squad.orders.x * CELL_SIZE, oy = squad.orders.y * CELL_SIZE;
              ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath();
              const leader = soldiers.find(sol => sol.squadId === squad.id && sol.hp > 0);
              if (leader) { ctx.moveTo(leader.position.x * CELL_SIZE, leader.position.y * CELL_SIZE); ctx.lineTo(ox, oy); }
              ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(ox, oy, 4, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(ox, oy, 12, 0, Math.PI*2); ctx.stroke();
          }
      }

      // Cleanup Stale Visual Refs
      if (Math.random() < 0.05) {
          for (const id of visualFacingsRef.current.keys()) {
              if (!soldiers.some(s => s.id === id) && !vehicles.some(v => v.id === id)) {
                  visualFacingsRef.current.delete(id);
              }
          }
      }

      ctx.restore();
      animationFrameId = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(animationFrameId);
  }, [viewport, showFogOverlay, selectedSquadId]);

  const getMouseWorldPos = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current; if (!canvas) return {x: 0, y: 0};
      const rect = canvas.getBoundingClientRect();
      return { x: ((clientX - rect.left) - viewport.x) / (CELL_SIZE * viewport.scale), y: ((clientY - rect.top) - viewport.y) / (CELL_SIZE * viewport.scale) };
  };

  const handleMouseDown = (e: React.MouseEvent) => { if (e.button === 0 || e.button === 1) { isDraggingRef.current = true; dragStartRef.current = { x: e.clientX, y: e.clientY }; } };
  
  const handleMouseMove = (e: React.MouseEvent) => {
      if (isDraggingRef.current && dragStartRef.current) {
          // Calculate delta synchronously using the current event and ref value
          const dx = e.clientX - dragStartRef.current.x;
          const dy = e.clientY - dragStartRef.current.y;
          
          // Update ref for next movement step
          dragStartRef.current = { x: e.clientX, y: e.clientY };
          
          // Update state with computed delta
          setViewport(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      }
  };
  
  const handleMouseUp = () => { isDraggingRef.current = false; dragStartRef.current = null; };
  
  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getMouseWorldPos(e.clientX, e.clientY);
    if (activeAbility !== 'NONE') { onAbilityCancel(); return; }
    let minDist = 2.0; let pickedSquadId: string | null = null;
    gameStateRef.current?.soldiers.forEach(s => { if (s.team === Team.BLUE && s.hp > 0) { const d = Math.sqrt((s.position.x - x)**2 + (s.position.y - y)**2); if (d < minDist) { minDist = d; pickedSquadId = s.squadId; } } });
    if (pickedSquadId) onSelectSoldier(pickedSquadId);
  };

  const handleWheel = (e: React.WheelEvent) => {
      const delta = -e.deltaY * 0.001; const newScale = Math.min(Math.max(viewport.scale + delta, 0.2), 3.0);
      const canvas = canvasRef.current; if (!canvas) return;
      const rect = canvas.getBoundingClientRect(); const mouseX = e.clientX - rect.left; const mouseY = e.clientY - rect.top;
      setViewport({ x: mouseX - (mouseX - viewport.x) * (newScale / viewport.scale), y: mouseY - (mouseY - viewport.y) * (newScale / viewport.scale), scale: newScale });
  };
  
  const handleRightClick = (e: React.MouseEvent<HTMLCanvasElement>) => { e.preventDefault(); const { x, y } = getMouseWorldPos(e.clientX, e.clientY); if (activeAbility !== 'NONE') onAbilityExecute({x, y}); else onMapRightClick({x, y}); };

  return (
    <div ref={containerRef} className="w-full h-full bg-[#050505] overflow-hidden cursor-crosshair" onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onWheel={handleWheel}>
        <canvas ref={canvasRef} onClick={handleClick} onContextMenu={handleRightClick} style={{ display: 'block' }} />
    </div>
  );
};

export default GameCanvas;