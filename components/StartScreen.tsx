


import React from 'react';
import { GameSettings, CommanderType } from '../types';
import { Play, Settings, Map, Users, Target, Activity, EyeOff, Skull, Infinity } from 'lucide-react';
import { PRESETS, COMMANDER_PRESETS } from '../constants';

interface StartScreenProps {
  settings: GameSettings;
  onSettingsChange: (newSettings: GameSettings) => void;
  onStart: () => void;
}

const StartScreen: React.FC<StartScreenProps> = ({ settings, onSettingsChange, onStart }) => {
  
  const update = (key: keyof GameSettings, value: any) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  return (
    <div className="h-screen w-screen bg-war-black flex flex-col items-center justify-center relative overflow-hidden">
        {/* Background Grid Animation */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(18,18,18,0.5)_1px,transparent_1px),linear-gradient(90deg,rgba(18,18,18,0.5)_1px,transparent_1px)] bg-[size:40px_40px] opacity-20 pointer-events-none"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-war-black/50 to-war-black pointer-events-none"></div>

        <div className="w-[900px] border border-war-border bg-war-dark shadow-2xl relative z-10 flex flex-col max-h-[90vh]">
            <header className="h-16 bg-war-panel border-b border-war-border flex items-center px-8 justify-between shrink-0">
                <div className="flex items-center gap-4">
                    <Activity className="text-team-blue animate-pulse" />
                    <div>
                        <h1 className="text-2xl font-bold tracking-[0.2em] text-white">WARZONE</h1>
                        <div className="text-[10px] text-war-muted font-mono tracking-widest uppercase">Mission Configuration</div>
                    </div>
                </div>
                <div className="text-right">
                    <div className="text-xs font-mono text-green-500">SYSTEM ONLINE</div>
                    <div className="text-[10px] text-war-muted">V2.6.0</div>
                </div>
            </header>
            
            <div className="p-8 grid grid-cols-2 gap-12 overflow-y-auto">
                {/* Left Col */}
                <div className="space-y-8">
                    <section>
                        <h3 className="text-xs font-bold text-team-blue uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Map size={14} /> Theater of Operations
                        </h3>
                        <div className="space-y-4">
                            <div className="space-y-1">
                                <label className="text-[10px] uppercase text-war-muted font-bold">Map Layout</label>
                                <select 
                                    className="w-full h-10 bg-war-black border border-war-border text-war-text px-3 font-mono text-xs focus:border-team-blue outline-none"
                                    value={settings.mapType}
                                    onChange={(e) => update('mapType', Number(e.target.value))}
                                >
                                    {Object.entries(PRESETS).map(([k, v]) => (
                                        <option key={k} value={k}>{v.toUpperCase()}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] uppercase text-war-muted font-bold">Map Size</label>
                                <div className="grid grid-cols-4 gap-2">
                                    {['SMALL', 'MEDIUM', 'LARGE', 'HUGE'].map((size) => (
                                        <button
                                            key={size}
                                            onClick={() => update('mapSize', size)}
                                            className={`h-8 border text-[10px] font-bold tracking-wider transition-all ${settings.mapSize === size ? 'bg-team-blue text-white border-team-blue' : 'bg-war-black text-war-muted border-war-border hover:border-war-text'}`}
                                        >
                                            {size}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </section>

                    <section>
                        <h3 className="text-xs font-bold text-team-blue uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Settings size={14} /> Mission Parameters
                        </h3>
                        <div className="space-y-4">
                             <div className="space-y-1">
                                <label className="text-[10px] uppercase text-war-muted font-bold">Tactical Systems</label>
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={() => update('fogOfWar', !settings.fogOfWar)}
                                        className={`flex-1 h-8 flex items-center justify-center gap-2 text-[10px] font-bold uppercase transition-all border ${settings.fogOfWar ? 'bg-team-blue/20 text-team-blue border-team-blue' : 'bg-war-black text-war-muted border-war-border'}`}
                                    >
                                        <EyeOff size={12} />
                                        FOG: {settings.fogOfWar ? 'ON' : 'OFF'}
                                    </button>
                                    <button 
                                        onClick={() => update('unlimitedPoints', !settings.unlimitedPoints)}
                                        className={`flex-1 h-8 flex items-center justify-center gap-2 text-[10px] font-bold uppercase transition-all border ${settings.unlimitedPoints ? 'bg-yellow-500/20 text-yellow-500 border-yellow-500' : 'bg-war-black text-war-muted border-war-border'}`}
                                    >
                                        <Infinity size={12} />
                                        SANDBOX: {settings.unlimitedPoints ? 'ON' : 'OFF'}
                                    </button>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <div className="flex justify-between">
                                    <label className="text-[10px] uppercase text-team-blue font-bold">Blufor Resources</label>
                                    <span className="text-[10px] font-mono text-team-blue">{settings.blueStartingPoints} PTS</span>
                                </div>
                                <input 
                                    type="range" min="0" max="2000" step="50"
                                    value={settings.blueStartingPoints}
                                    onChange={(e) => update('blueStartingPoints', Number(e.target.value))}
                                    className="w-full h-1 bg-war-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-team-blue"
                                />
                            </div>
                             <div className="space-y-1">
                                <div className="flex justify-between">
                                    <label className="text-[10px] uppercase text-team-orange font-bold">Opfor Resources</label>
                                    <span className="text-[10px] font-mono text-team-orange">{settings.orangeStartingPoints} PTS</span>
                                </div>
                                <input 
                                    type="range" min="0" max="2000" step="50"
                                    value={settings.orangeStartingPoints}
                                    onChange={(e) => update('orangeStartingPoints', Number(e.target.value))}
                                    className="w-full h-1 bg-war-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-team-orange"
                                />
                            </div>
                        </div>
                    </section>
                </div>

                {/* Right Col */}
                <div className="space-y-8">
                     <section>
                        <h3 className="text-xs font-bold text-team-blue uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Skull size={14} /> Enemy Commander
                        </h3>
                        <div className="space-y-4">
                            <div className="space-y-1">
                                <label className="text-[10px] uppercase text-war-muted font-bold">AI Personality</label>
                                <select 
                                    className="w-full h-10 bg-war-black border border-war-border text-war-text px-3 font-mono text-xs focus:border-team-orange outline-none"
                                    value={settings.enemyCommander}
                                    onChange={(e) => update('enemyCommander', e.target.value as CommanderType)}
                                >
                                    {Object.entries(COMMANDER_PRESETS).map(([k, v]) => (
                                        <option key={k} value={k}>{v}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] uppercase text-war-muted font-bold">AI Tick Rate (Difficulty)</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {['ROOKIE', 'VETERAN', 'ELITE'].map((diff) => (
                                        <button
                                            key={diff}
                                            onClick={() => update('difficulty', diff)}
                                            className={`h-8 border text-[10px] font-bold tracking-wider transition-all ${settings.difficulty === diff ? 'bg-team-orange text-white border-team-orange' : 'bg-war-black text-war-muted border-war-border hover:border-war-text'}`}
                                        >
                                            {diff}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </section>
                     <section>
                        <h3 className="text-xs font-bold text-team-blue uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Users size={14} /> Force Composition
                        </h3>
                        <div className="space-y-4">
                            <div className="space-y-1">
                                <div className="flex justify-between">
                                    <label className="text-[10px] uppercase text-war-muted font-bold">Blue Squads</label>
                                    <span className="text-[10px] font-mono text-white">{settings.blueSquads} UNITS</span>
                                </div>
                                <input 
                                    type="range" min="1" max="10" 
                                    value={settings.blueSquads}
                                    onChange={(e) => update('blueSquads', Number(e.target.value))}
                                    className="w-full h-1 bg-war-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-team-blue"
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="flex justify-between">
                                    <label className="text-[10px] uppercase text-war-muted font-bold">Orange Squads</label>
                                    <span className="text-[10px] font-mono text-white">{settings.orangeSquads} UNITS</span>
                                </div>
                                <input 
                                    type="range" min="1" max="10" 
                                    value={settings.orangeSquads}
                                    onChange={(e) => update('orangeSquads', Number(e.target.value))}
                                    className="w-full h-1 bg-war-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-team-orange"
                                />
                            </div>
                        </div>
                    </section>
                </div>
            </div>

            <footer className="h-20 bg-war-dark border-t border-war-border flex items-center justify-end px-8 shrink-0">
                 <button 
                    onClick={onStart}
                    className="h-10 px-8 bg-team-blue hover:bg-blue-600 text-white font-bold tracking-[0.2em] text-sm uppercase transition-all flex items-center gap-2"
                 >
                    <Play size={16} /> Deploy Task Force
                 </button>
            </footer>
        </div>
    </div>
  );
};

export default StartScreen;