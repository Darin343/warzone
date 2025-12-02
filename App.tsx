import React, { useState, useEffect, useCallback, useRef } from 'react';
import GameCanvas from './components/GameCanvas';
import SquadList from './components/SquadList';
import RadioLog from './components/Radio';
import StartScreen from './components/StartScreen';
import { GameState, Soldier, Squad, Team, SquadType, SoldierState, RadioMessage, GameMap, Position, VehicleType, VehicleState, SpawnZone, Flag, GameSettings, GameConfig, AbilityType, CommanderType } from './types';
import { updateGame, createMap, findSafeSpawn, findNearestValidPosition, spawnExplosion, getVehicleSpawnPoint } from './services/gameEngine';
import { generateRadioChatter } from './services/geminiService';
import { TICK_RATE, PRESETS, CHATTER_CHANCE, CP_START, COST_UAV, COST_CUAV, COST_REINFORCE, COST_MISSILE, UAV_DURATION, CUAV_DURATION, MISSILE_DAMAGE, MISSILE_RADIUS, CAPTURES_TO_WIN, MAX_AERIAL_VEHICLES, FIELD_OF_VIEW, HELI_VIEW_RADIUS, COST_JEEP, COST_ATTACK_HELI, ATTACK_HELI_DURATION, ATTACK_HELI_HP, CLIP_SIZE, COST_DRONE, DRONE_HP, COST_TANK, TANK_HP, PASSIVE_POINTS_TICK, SQUAD_SIZE_DEFENDER, SQUAD_SIZE_MORTAR, SQUAD_SIZE_DEFAULT } from './constants';
import { Play, Pause, RefreshCw, ZoomIn, ZoomOut, Crosshair, UserPlus, Satellite, Home, Flag as FlagIcon, WifiOff, Eye, Truck, Zap, Send, Shield } from 'lucide-react';

const App: React.FC = () => {
  const [gameStarted, setGameStarted] = useState(false);
  const [settings, setSettings] = useState<GameSettings>({
      mapType: 1,
      mapSize: 'LARGE',
      difficulty: 'VETERAN',
      blueStartingPoints: 100,
      orangeStartingPoints: 100,
      unlimitedPoints: false,
      blueSquads: 4,
      orangeSquads: 4,
      squadSize: 6,
      fogOfWar: true,
      enemyCommander: CommanderType.BALANCED
  });

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedSquadId, setSelectedSquadId] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 0.8 });
  const [showFogOverlay, setShowFogOverlay] = useState<boolean>(true);
  const [activeAbility, setActiveAbility] = useState<AbilityType>('NONE');
  
  const gameStateRef = useRef<GameState | null>(null);
  const rafRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);

  const initGame = useCallback(() => {
    let width = 60, height = 45; 
    if (settings.mapSize === 'MEDIUM') { width = 90; height = 65; }
    if (settings.mapSize === 'LARGE') { width = 120; height = 90; }
    if (settings.mapSize === 'HUGE') { width = 160; height = 120; }
    
    // Scale up Sahel maps to account for the void space, ensuring playable area feels right
    // Doubled scaling factor and biased towards width for rectangular shape
    if (settings.mapType === 14) { 
        width = Math.floor(width * 3.0); 
        height = Math.floor(height * 2.0); 
    }

    // Map generation now returns spawn zones and flags based on the map layout
    const { map, spawnZones, flags } = createMap(settings.mapType, width, height);
    
    const config: GameConfig = {
        width: map.width, 
        height: map.height,
        visionRange: settings.mapSize === 'HUGE' || settings.mapType === 14 ? 30 : 22,
        pointsPerKill: 10,
        passivePoints: PASSIVE_POINTS_TICK,
        aiTickRate: settings.difficulty === 'ELITE' ? 5 : 10,
        fogOfWar: settings.fogOfWar,
        commanderType: settings.enemyCommander,
        unlimitedPoints: settings.unlimitedPoints
    };

    const soldiers: Soldier[] = [];
    const squads: Squad[] = [];

    const spawnSquad = (team: Team, id: string, type: SquadType, zone: SpawnZone) => {
      const memberIds: string[] = [];
      
      // Determine squad size based on type
      let count = SQUAD_SIZE_DEFAULT;
      if (type === SquadType.DEFENDER) count = SQUAD_SIZE_DEFENDER;
      if (type === SquadType.MORTAR) count = SQUAD_SIZE_MORTAR;
      // Use setting override for default/strike types if configured in UI (which currently defaults to 6)
      if (type === SquadType.STRIKE) count = settings.squadSize;

      for (let i = 0; i < count; i++) {
        const sid = `${id}-${i}`;
        memberIds.push(sid);
        const pos = findSafeSpawn(map, zone.x + zone.w/2, zone.y + Math.random() * zone.h, 6);
        soldiers.push({
          id: sid, team, squadId: id, position: pos, hp: 100, maxHp: 100,
          state: SoldierState.IDLE, stateDuration: Math.floor(Math.random() * 100), type, path: [], targetId: null,
          facing: team === Team.BLUE ? 0 : Math.PI, lastShotTime: 0, ammo: 30, stuckFrameCount: 0, respawnTimer: 0,
          lastPosition: { ...pos }, lastPositionTime: 0, isVisibleToPlayer: team === Team.BLUE, specialCooldown: 0,
          suppression: 0, reloading: false, reloadTimer: 0, clipAmmo: CLIP_SIZE, muzzleFlashTime: 0
        });
      }
      squads.push({
        id, team, type, memberIds, knownEnemies: [], orders: null, patrolTarget: null,
        color: team === Team.BLUE ? '#3b82f6' : '#f97316', lastBackupRequestTime: 0
      });
    };

    const zoneBlue = spawnZones.find(z => z.team === Team.BLUE)!;
    const zoneOrange = spawnZones.find(z => z.team === Team.ORANGE)!;
    
    const SQUAD_NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima"];
    const SQUAD_NAMES_ORANGE = ["X-Ray", "Yankee", "Zulu", "Whiskey", "Victor", "Uniform", "Tango", "Sierra", "Romeo", "Quebec", "Papa", "Oscar"];
    const TYPES = [SquadType.STRIKE, SquadType.DEFENDER, SquadType.MORTAR, SquadType.SNIPER];

    // Spawn Blue Squads (Random Types)
    for(let i=0; i<settings.blueSquads; i++) {
        const type = TYPES[Math.floor(Math.random() * TYPES.length)];
        const name = SQUAD_NAMES[i] || `Squad ${i+1}`;
        spawnSquad(Team.BLUE, name, type, zoneBlue);
    }

    // Spawn Orange Squads (Random Types)
    for(let i=0; i<settings.orangeSquads; i++) {
        const type = TYPES[Math.floor(Math.random() * TYPES.length)];
        const name = SQUAD_NAMES_ORANGE[i] || `Squad ${i+1}`;
        spawnSquad(Team.ORANGE, name, type, zoneOrange);
    }

    const initialState: GameState = {
      config, map, soldiers, squads, projectiles: [], vehicles: [], explosions: [], mines: [], spawnZones, flags,
      radioLog: [{ id: 'sys-1', senderId: 'SYS', content: 'Tactical Uplink Established. Objective: Capture Enemy Flag.', timestamp: Date.now(), type: 'command' }],
      time: 0, points: settings.blueStartingPoints, enemyPoints: settings.orangeStartingPoints, blueCaptures: 0, orangeCaptures: 0, winner: null
    };

    setGameState(initialState);
    gameStateRef.current = initialState;
    setSelectedSquadId(null);
    setIsPlaying(true);
    // Center viewport on map center initially
    setViewport({ x: (window.innerWidth / 2) - (map.width * 20 * 0.4), y: (window.innerHeight / 2) - (map.height * 20 * 0.4), scale: 0.4 });
  }, [settings]);

  const loop = useCallback((timestamp: number) => {
    if (!isPlaying || !gameStateRef.current) return;
    if (gameStateRef.current.winner) { setIsPlaying(false); setGameState({...gameStateRef.current}); return; }

    if (timestamp - lastTickRef.current > TICK_RATE) {
      const current = gameStateRef.current;
      const next = updateGame(current);
      if (selectedSquadId) { if (!next.squads.find(s => s.id === selectedSquadId)) setSelectedSquadId(null); }

      if (Math.random() < CHATTER_CHANCE) {
        const activeSoldiers = next.soldiers.filter(s => s.hp > 0);
        if (activeSoldiers.length > 0) {
           const speaker = activeSoldiers[Math.floor(Math.random() * activeSoldiers.length)];
           const squad = next.squads.find(s => s.id === speaker.squadId);
           if (squad) {
             let situation: any = 'IDLE';
             if (speaker.state === SoldierState.ATTACKING) situation = 'ENEMY_SPOTTED';
             if (speaker.state === SoldierState.RETREATING) situation = 'UNDER_FIRE';
             if (speaker.state === SoldierState.MOVING) situation = 'MOVING';
             const myFlag = next.flags.find(f => f.team === squad.team);
             if (myFlag && !myFlag.isHome) situation = 'MAN_DOWN'; 
             if (situation !== 'IDLE' || Math.random() < 0.05) {
                generateRadioChatter(squad, situation).then(text => {
                   setGameState(prev => {
                      if (!prev) return null;
                      const newLog = [...prev.radioLog, { id: Date.now().toString(), senderId: `${squad.id}-${speaker.id.split('-')[1]}`, content: text, timestamp: Date.now(), type: (situation === 'UNDER_FIRE' ? 'alert' : 'chatter') as 'alert' | 'chatter' }].slice(-50); 
                      const updatedWithLog = { ...prev, radioLog: newLog };
                      gameStateRef.current = updatedWithLog; return updatedWithLog;
                   });
                });
             }
           }
        }
      }
      gameStateRef.current = next; setGameState(next); lastTickRef.current = timestamp;
    }
    rafRef.current = requestAnimationFrame(loop);
  }, [isPlaying, selectedSquadId]); 

  useEffect(() => {
    if (isPlaying && gameStarted) rafRef.current = requestAnimationFrame(loop); else cancelAnimationFrame(rafRef.current);
    return () => cancelAnimationFrame(rafRef.current);
  }, [isPlaying, gameStarted, loop]);

  const handleSquadSelect = (id: string) => { if (activeAbility === 'NONE') setSelectedSquadId(id === selectedSquadId ? null : id); };

  const handleSquadBehaviorChange = (squadId: string, type: SquadType) => {
      if (gameStateRef.current) {
          const newSquads = gameStateRef.current.squads.map(s => s.id === squadId ? { ...s, type: type, patrolTarget: null } : s);
          const newSoldiers = gameStateRef.current.soldiers.map(s => s.squadId === squadId ? { ...s, type: type, state: SoldierState.IDLE, path: [] } : s);
          const nextState = { ...gameStateRef.current, squads: newSquads, soldiers: newSoldiers };
          setGameState(nextState); gameStateRef.current = nextState;
      }
  };

  const handleAbilityExecute = (pos: Position) => {
    if (!gameStateRef.current) return;
    const currentCP = gameStateRef.current.points;
    const unlimited = gameStateRef.current.config.unlimitedPoints;
    const currentVehicles = gameStateRef.current.vehicles;
    let newState: GameState | null = null;
    let cost = 0;
    
    if (activeAbility === 'MISSILE') {
        if (unlimited || currentCP >= COST_MISSILE) {
            cost = COST_MISSILE;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.MISSILE);
            const missile = { id: `missile-${Date.now()}`, type: VehicleType.MISSILE, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: 0, hp: 1, maxHp: 1 };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, missile], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Cruise missile inbound on designated coordinates.' }].slice(-50) };
        }
    } 
    else if (activeAbility === 'REINFORCE') {
        if (unlimited || currentCP >= COST_REINFORCE) {
            cost = COST_REINFORCE;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.HELICOPTER);
            const heli = { id: `heli-${Date.now()}`, type: VehicleType.HELICOPTER, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: 0, hp: 500, maxHp: 500, payload: { type: 'SQUAD', count: 4 } };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, heli], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Airborne reinforcements deployed.' }].slice(-50) };
        }
    }
    else if (activeAbility === 'JEEP') {
        if (unlimited || currentCP >= COST_JEEP) {
            cost = COST_JEEP;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.JEEP);
            const jeep = { id: `jeep-${Date.now()}`, type: VehicleType.JEEP, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: 0, hp: 300, maxHp: 300, payload: { type: 'SQUAD', count: 4 } };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, jeep], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Mobile infantry unit dispatched.' }].slice(-50) };
        }
    }
    else if (activeAbility === 'TANK') {
        if (unlimited || currentCP >= COST_TANK) {
            cost = COST_TANK;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.TANK);
            const tank = { id: `tank-${Date.now()}`, type: VehicleType.TANK, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: 0, hp: TANK_HP, maxHp: TANK_HP };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, tank], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Main Battle Tank rolling out.' }].slice(-50) };
        }
    }
    else if (activeAbility === 'ATTACK_HELI') {
        if (unlimited || currentCP >= COST_ATTACK_HELI) {
            cost = COST_ATTACK_HELI;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.ATTACK_HELI);
            const heli = { id: `aheli-${Date.now()}`, type: VehicleType.ATTACK_HELI, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: ATTACK_HELI_DURATION, hp: ATTACK_HELI_HP, maxHp: ATTACK_HELI_HP };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, heli], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Gunship inbound! Close air support active.' }].slice(-50) };
        }
    }
    else if (activeAbility === 'DRONE') {
        if (unlimited || currentCP >= COST_DRONE) {
            cost = COST_DRONE;
            const spawnPos = getVehicleSpawnPoint(gameStateRef.current, Team.BLUE, VehicleType.DRONE);
            const drone = { id: `drone-${Date.now()}`, type: VehicleType.DRONE, team: Team.BLUE, position: spawnPos, rotation: 0, targetPos: pos, state: VehicleState.INBOUND, stateTimer: 0, hp: DRONE_HP, maxHp: DRONE_HP };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, drone], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: 'Hunter-Killer drone launched.' }].slice(-50) };
        }
    }
    else if (activeAbility === 'UAV') {
        const activeAerials = currentVehicles.filter(v => v.team === Team.BLUE && (v.type === VehicleType.UAV || v.type === VehicleType.CUAV));
        if ((unlimited || currentCP >= COST_UAV) && activeAerials.length < MAX_AERIAL_VEHICLES) {
            cost = COST_UAV;
            const uav = { id: `uav-${Date.now()}`, type: VehicleType.UAV, team: Team.BLUE, position: { x: pos.x, y: pos.y }, rotation: 0, targetPos: pos, state: VehicleState.ACTION, stateTimer: UAV_DURATION, hp: 100, maxHp: 100 };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, uav], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: `UAV deploying to Sector ${Math.floor(pos.x/10)}.` }].slice(-50) };
        }
    }
    else if (activeAbility === 'CUAV') {
        const activeAerials = currentVehicles.filter(v => v.team === Team.BLUE && (v.type === VehicleType.UAV || v.type === VehicleType.CUAV));
        if ((unlimited || currentCP >= COST_CUAV) && activeAerials.length < MAX_AERIAL_VEHICLES) {
            cost = COST_CUAV;
            const cuav = { id: `cuav-${Date.now()}`, type: VehicleType.CUAV, team: Team.BLUE, position: { x: pos.x, y: pos.y }, rotation: 0, targetPos: pos, state: VehicleState.ACTION, stateTimer: CUAV_DURATION, hp: 100, maxHp: 100 };
            newState = { ...gameStateRef.current, vehicles: [...gameStateRef.current.vehicles, cuav], points: unlimited ? currentCP : currentCP - cost, radioLog: [...gameStateRef.current.radioLog, { id: `cmd-${Date.now()}`, senderId: 'CMD', type: 'command' as const, timestamp: Date.now(), content: `Counter-UAV jamming active in Sector ${Math.floor(pos.x/10)}.` }].slice(-50) };
        }
    }
    if (newState) { setGameState(newState); gameStateRef.current = newState; }
  };

  const handleAbilityCancel = () => { setActiveAbility('NONE'); };
  const handleMapRightClick = (pos: Position) => {
    if (selectedSquadId && gameState) {
      const validPos = findNearestValidPosition(pos, gameState.map);
      const newSquads = gameState.squads.map(s => s.id === selectedSquadId ? { ...s, orders: validPos, patrolTarget: null } : s);
      const logMsg: RadioMessage = { id: Date.now().toString(), senderId: 'CMD', content: `Squad ${selectedSquadId}, moving to ${Math.floor(validPos.x)},${Math.floor(validPos.y)}.`, timestamp: Date.now(), type: 'command' };
      const nextState = { ...gameState, squads: newSquads, radioLog: [...gameState.radioLog, logMsg].slice(-50) };
      setGameState(nextState); gameStateRef.current = nextState; 
    }
  };

  const adjustZoom = (delta: number) => { setViewport(prev => ({ ...prev, scale: Math.min(Math.max(prev.scale + delta, 0.2), 3.0) })); };
  const handleStartGame = () => { setGameStarted(true); initGame(); };
  const getAerialCount = () => { if (!gameState) return 0; return gameState.vehicles.filter(v => v.team === Team.BLUE && (v.type === VehicleType.UAV || v.type === VehicleType.CUAV)).length; }
  
  if (!gameStarted) return <StartScreen settings={settings} onSettingsChange={setSettings} onStart={handleStartGame} />;
  if (!gameState) return <div className="flex h-screen items-center justify-center bg-war-black text-war-muted font-mono tracking-widest text-xl">INITIALIZING WARZONE...</div>;

  return (
    <div className="flex h-screen bg-war-black text-war-text overflow-hidden font-sans select-none">
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-war-dark border-b border-war-border flex items-center justify-between px-6 shrink-0 z-10">
           <div className="flex items-center gap-6">
             <div className="flex flex-col">
                <h1 className="text-xl font-bold tracking-[0.2em] text-white font-sans leading-none">WARZONE</h1>
                <span className="text-[9px] text-war-muted tracking-widest">TACTICAL COMMAND v2.6</span>
             </div>
             <div className="h-8 w-px bg-war-border mx-2"></div>
             <div className="flex items-center gap-1">
                <button onClick={() => setIsPlaying(!isPlaying)} disabled={!!gameState.winner} className={`h-8 px-3 border border-war-border uppercase text-xs font-bold tracking-wider hover:bg-white/5 transition-colors ${isPlaying ? 'text-green-500 border-green-900/50' : 'text-war-text'} disabled:opacity-50`}>{isPlaying ? "HALT" : "EXECUTE"}</button>
                <button onClick={() => setGameStarted(false)} className="h-8 w-8 flex items-center justify-center border border-war-border text-war-text hover:text-white hover:bg-white/5" title="Exit Mission"><Home size={14} /></button>
             </div>
             <div className="flex items-center gap-0.5">
                <button onClick={() => adjustZoom(-0.1)} className="h-8 w-8 flex items-center justify-center border border-war-border hover:bg-white/5"><ZoomOut size={14} /></button>
                <div className="h-8 px-2 flex items-center justify-center border-y border-war-border font-mono text-xs bg-war-panel min-w-[4rem]">ZM {Math.round(viewport.scale * 100)}%</div>
                <button onClick={() => adjustZoom(0.1)} className="h-8 w-8 flex items-center justify-center border border-war-border hover:bg-white/5"><ZoomIn size={14} /></button>
                <button onClick={() => setShowFogOverlay(!showFogOverlay)} className={`h-8 w-8 ml-2 flex items-center justify-center border ${showFogOverlay ? 'border-team-blue text-team-blue bg-team-blue/10' : 'border-war-border text-war-muted hover:bg-white/5'}`} title="Toggle Visual Fog Overlay"><Eye size={14} /></button>
             </div>
           </div>
           <div className="flex items-center gap-8 text-sm font-bold tracking-wider font-mono">
               <div className="flex items-center gap-2 text-team-blue"><FlagIcon size={14} fill="currentColor" /><span>{gameState.blueCaptures}/{CAPTURES_TO_WIN}</span></div>
               <div className="h-4 w-px bg-war-border"></div>
               <div className="flex items-center gap-2 text-team-orange"><span>{gameState.orangeCaptures}/{CAPTURES_TO_WIN}</span><FlagIcon size={14} fill="currentColor" /></div>
           </div>
           <div className="flex items-center gap-6 text-xs font-mono text-war-muted">
              <div className="flex items-center gap-2"><div className="w-2 h-2 bg-team-blue"></div><span>BLUFOR ({settings.blueSquads})</span></div>
              <div className="flex items-center gap-2"><div className="w-2 h-2 bg-team-orange"></div><span>OPFOR ({settings.orangeSquads})</span></div>
              <div className="border border-war-border px-2 py-1 bg-war-panel text-green-500">{(gameState.time / (1000/TICK_RATE)).toFixed(1)}s</div>
           </div>
        </header>

        <main className="flex-1 flex overflow-hidden relative">
           <aside className="w-72 border-r border-war-border bg-war-dark hidden md:flex flex-col z-10">
              <div className="p-2 border-b border-war-border bg-war-panel"><h2 className="text-[10px] font-bold text-war-muted uppercase tracking-widest pl-2">Task Force Status</h2></div>
              <div className="flex-1 overflow-y-auto">
                <SquadList squads={gameState.squads} soldiers={gameState.soldiers} selectedSquadId={selectedSquadId} onSelectSquad={handleSquadSelect} onUpdateBehavior={handleSquadBehaviorChange} />
              </div>
           </aside>

           <div className="flex-1 relative flex flex-col bg-war-black overflow-hidden">
              <div className={`flex-1 flex relative ${activeAbility !== 'NONE' ? 'cursor-crosshair' : 'cursor-default'}`}>
                 <GameCanvas gameState={gameState} selectedSquadId={selectedSquadId} onSelectSoldier={handleSquadSelect} onMapRightClick={handleMapRightClick} viewport={viewport} setViewport={setViewport} showFogOverlay={showFogOverlay} activeAbility={activeAbility} onAbilityExecute={handleAbilityExecute} onAbilityCancel={handleAbilityCancel} />
              </div>

              {gameState.winner && (
                  <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center animate-in fade-in duration-1000">
                      <div className={`border-2 p-12 text-center max-w-2xl w-full shadow-[0_0_50px_rgba(0,0,0,0.5)] ${gameState.winner === Team.BLUE ? 'border-team-blue bg-team-blue/10' : 'border-team-orange bg-team-orange/10'}`}>
                          <h2 className={`text-6xl font-black tracking-widest mb-4 font-sans uppercase ${gameState.winner === Team.BLUE ? 'text-team-blue' : 'text-team-orange'}`}>{gameState.winner === Team.BLUE ? 'MISSION ACCOMPLISHED' : 'MISSION FAILED'}</h2>
                          <p className="text-white font-mono text-xl mb-10 tracking-widest">{gameState.winner === Team.BLUE ? 'BLUFOR VICTORY' : 'OPFOR VICTORY'} - FLAG SECURED</p>
                          <button onClick={() => setGameStarted(false)} className={`px-10 py-4 font-bold tracking-[0.2em] uppercase transition-all hover:scale-105 ${gameState.winner === Team.BLUE ? 'bg-team-blue text-white hover:bg-blue-600' : 'bg-team-orange text-white hover:bg-orange-600'}`}>RETURN TO BASE</button>
                      </div>
                  </div>
              )}
              {!isPlaying && !gameState.winner && (
                <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] pointer-events-none flex items-center justify-center z-20">
                    <div className="border border-war-border bg-war-dark p-8 shadow-2xl text-center pointer-events-auto min-w-[300px]">
                        <div className="text-white font-sans text-2xl tracking-[0.25em] font-bold mb-4 border-b border-war-border pb-2">PAUSED</div>
                        <div className="text-war-text font-mono text-xs mb-6">AWAITING INPUT</div>
                        <button onClick={() => setIsPlaying(true)} className="px-6 py-2 bg-team-blue/10 border border-team-blue text-team-blue hover:bg-team-blue hover:text-white transition-all uppercase tracking-widest text-sm font-bold">Resume Operation</button>
                    </div>
                </div>
              )}

              <div className="h-24 border-t border-war-border bg-war-dark flex items-center justify-between px-8 z-20 shadow-2xl relative">
                 <div className="flex flex-col border-r border-war-border pr-8 mr-8 h-full justify-center">
                     <div className="text-war-muted text-[10px] uppercase tracking-wider mb-1">Available Resources</div>
                     <div className="text-4xl text-white font-mono font-bold leading-none">
                         {gameState.config.unlimitedPoints ? <span className="text-yellow-500">∞</span> : Math.floor(gameState.points)} 
                         <span className="text-sm text-war-muted ml-1">POINTS</span>
                     </div>
                 </div>

                 <div className="flex items-center gap-4 flex-1">
                     <button onClick={() => setActiveAbility(activeAbility === 'DRONE' ? 'NONE' : 'DRONE')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_DRONE} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'DRONE' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                         <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Send size={16} /></div>
                         <div className="text-[10px] font-bold uppercase text-white tracking-wider">DRONE</div>
                         <div className="text-xs font-mono text-team-blue">{COST_DRONE} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'JEEP' ? 'NONE' : 'JEEP')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_JEEP} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'JEEP' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                         <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Truck size={16} /></div>
                         <div className="text-[10px] font-bold uppercase text-white tracking-wider">JEEP</div>
                         <div className="text-xs font-mono text-team-blue">{COST_JEEP} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'REINFORCE' ? 'NONE' : 'REINFORCE')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_REINFORCE} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'REINFORCE' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                         <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><UserPlus size={16} /></div>
                         <div className="text-[10px] font-bold uppercase text-white tracking-wider">TAC INSERT</div>
                         <div className="text-xs font-mono text-team-blue">{COST_REINFORCE} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'TANK' ? 'NONE' : 'TANK')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_TANK} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'TANK' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                         <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Shield size={16} /></div>
                         <div className="text-[10px] font-bold uppercase text-white tracking-wider">TANK</div>
                         <div className="text-xs font-mono text-team-blue">{COST_TANK} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'ATTACK_HELI' ? 'NONE' : 'ATTACK_HELI')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_ATTACK_HELI} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'ATTACK_HELI' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                        <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Crosshair size={16} /></div>
                        <div className="text-[10px] font-bold uppercase text-white tracking-wider">GUNSHIP</div>
                        <div className="text-xs font-mono text-team-blue">{COST_ATTACK_HELI} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'MISSILE' ? 'NONE' : 'MISSILE')} disabled={!gameState.config.unlimitedPoints && gameState.points < COST_MISSILE} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'MISSILE' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                        <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Zap size={16} /></div>
                        <div className="text-[10px] font-bold uppercase text-white tracking-wider">MISSILE</div>
                        <div className="text-xs font-mono text-team-blue">{COST_MISSILE} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'UAV' ? 'NONE' : 'UAV')} disabled={(!gameState.config.unlimitedPoints && gameState.points < COST_UAV) || getAerialCount() >= MAX_AERIAL_VEHICLES} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'UAV' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                        <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><Satellite size={16} /></div>
                        <div className="text-[10px] font-bold uppercase text-white tracking-wider">UAV</div>
                        <div className="text-xs font-mono text-team-blue">{COST_UAV} PTS</div>
                     </button>
                     <button onClick={() => setActiveAbility(activeAbility === 'CUAV' ? 'NONE' : 'CUAV')} disabled={(!gameState.config.unlimitedPoints && gameState.points < COST_CUAV) || getAerialCount() >= MAX_AERIAL_VEHICLES} className={`group flex flex-col items-start gap-1 p-3 border transition-all w-28 h-16 relative overflow-hidden ${activeAbility === 'CUAV' ? 'bg-team-blue/20 border-team-blue' : 'border-war-border bg-war-panel hover:bg-white/5 disabled:opacity-30'}`}>
                        <div className="absolute top-0 right-0 p-1 opacity-20 group-hover:opacity-100 transition-opacity"><WifiOff size={16} /></div>
                        <div className="text-[10px] font-bold uppercase text-white tracking-wider">C-UAV</div>
                        <div className="text-xs font-mono text-team-blue">{COST_CUAV} PTS</div>
                     </button>
                 </div>
              </div>
              
              <div className="absolute bottom-24 right-8 z-20 w-80 h-48 bg-war-dark border border-war-border shadow-2xl flex flex-col">
                  <RadioLog messages={gameState.radioLog} selectedSquad={selectedSquadId ? gameState.squads.find(s => s.id === selectedSquadId) : undefined} soldiers={gameState.soldiers} allSquads={gameState.squads} />
              </div>
           </div>
        </main>
      </div>
    </div>
  );
};

export default App;