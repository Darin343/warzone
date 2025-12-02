

import React from 'react';
import { Squad, Soldier, Team, SquadType } from '../types';
import { Users, Shield, Sword, Target, Crosshair, ChevronDown } from 'lucide-react';

interface SquadListProps {
  squads: Squad[];
  soldiers: Soldier[];
  selectedSquadId: string | null;
  onSelectSquad: (id: string) => void;
  onUpdateBehavior?: (squadId: string, behavior: SquadType) => void;
}

const SquadList: React.FC<SquadListProps> = ({ squads, soldiers, selectedSquadId, onSelectSquad, onUpdateBehavior }) => {
  
  const getIcon = (type: SquadType) => {
    switch (type) {
      case SquadType.STRIKE: return <Sword size={12} />;
      case SquadType.DEFENDER: return <Shield size={12} />;
      case SquadType.MORTAR: return <Target size={12} />;
      case SquadType.SNIPER: return <Crosshair size={12} />;
    }
  };

  const handleBehaviorChange = (e: React.ChangeEvent<HTMLSelectElement>, squadId: string) => {
      e.stopPropagation();
      if (onUpdateBehavior) {
          onUpdateBehavior(squadId, e.target.value as SquadType);
      }
  };

  const renderTeamSquads = (team: Team) => {
    const teamSquads = squads.filter(s => s.team === team);
    return (
      <div className="mb-8 px-4 mt-4">
        <h3 className={`text-[10px] font-bold mb-3 uppercase tracking-widest border-b pb-1 flex justify-between ${team === Team.BLUE ? 'text-team-blue border-team-blue/30' : 'text-team-orange border-team-orange/30'}`}>
          <span>{team} // UNIT_LIST</span>
          <span>{teamSquads.length}</span>
        </h3>
        <div className="space-y-1">
          {teamSquads.map(squad => {
            const members = soldiers.filter(s => s.squadId === squad.id);
            const alive = members.filter(s => s.hp > 0).length;
            const isSelected = selectedSquadId === squad.id;

            return (
              <div 
                key={squad.id}
                onClick={() => {
                    // Only allow Blue team selection
                    if (squad.team === Team.BLUE) onSelectSquad(squad.id);
                }}
                className={`group relative p-2 border-l-2 transition-all ${
                  squad.team === Team.ORANGE ? 'cursor-default opacity-80' : 'cursor-pointer'
                } ${
                  isSelected 
                    ? 'bg-green-500/10 border-green-500 text-green-500 shadow-[0_0_10px_rgba(34,197,94,0.2)]' 
                    : 'border-war-border hover:bg-white/5 hover:border-war-text'
                }`}
              >
                {/* Background scanline effect on hover */}
                {squad.team === Team.BLUE && <div className="absolute inset-0 bg-gradient-to-r from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />}
                
                <div className="flex justify-between items-center mb-1 relative z-10">
                  <span className={`font-mono text-xs font-bold tracking-wider ${isSelected ? 'text-green-400' : 'text-war-text'}`}>
                      {squad.id.toUpperCase()}
                  </span>
                  
                  {isSelected && squad.team === Team.BLUE ? (
                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                          <select 
                              value={squad.type}
                              onChange={(e) => handleBehaviorChange(e, squad.id)}
                              className="bg-black text-[9px] uppercase border border-green-500 text-green-500 outline-none px-1 py-0.5 cursor-pointer appearance-none pr-4 hover:bg-green-900/20"
                          >
                              {Object.values(SquadType).map(b => (
                                  <option key={b} value={b}>{b}</option>
                              ))}
                          </select>
                          <ChevronDown size={10} className="absolute right-0.5 top-1/2 -translate-y-1/2 pointer-events-none text-green-500" />
                      </div>
                  ) : (
                      <div className={`flex items-center gap-1 text-[10px] uppercase ${isSelected ? 'text-green-500' : 'text-war-muted'}`}>
                        {getIcon(squad.type)}
                        <span>{squad.type}</span>
                      </div>
                  )}
                </div>
                
                <div className="flex justify-between text-[10px] font-mono relative z-10">
                  <span className={isSelected ? 'text-green-500/70' : 'text-war-muted'}>STR:</span>
                  <span className={alive === 0 ? 'text-red-500' : (isSelected ? 'text-green-400' : 'text-war-text')}>
                      {alive.toString().padStart(2, '0')}/{members.length.toString().padStart(2, '0')}
                  </span>
                </div>
                
                {/* Micro Health bar */}
                <div className="w-full bg-war-black h-[2px] mt-2 relative z-10">
                   <div 
                    className={`h-full ${team === Team.BLUE ? (isSelected ? 'bg-green-500' : 'bg-team-blue') : 'bg-team-orange'}`} 
                    style={{ width: `${(alive / members.length) * 100}%` }}
                   />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto">
      {renderTeamSquads(Team.BLUE)}
      {renderTeamSquads(Team.ORANGE)}
    </div>
  );
};

export default SquadList;
